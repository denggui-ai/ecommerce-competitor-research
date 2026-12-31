"""Reconcile local CSV, workbooks and product image manifests without modifying collection state."""

import argparse
import csv
import io
import json
import os
import re
from collections import Counter
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from openpyxl import load_workbook
from PIL import Image

from data import price, selected_label, write
from ego import item
from progress import read, status
from sources import route
from matching import Pictures, Reviews, image_key, fingerprint

COLUMNS = [
    "商品ID",
    "类别",
    "规格",
    "内容",
    "日期",
    "追评",
    "采集时间",
    "SHA256",
    "来源",
]
KINDS = {"规格价", "评价", "主图", "详情", "商品说明"}
HEAD = [
    "来源",
    "来源行",
    "商品 ID",
    "类别",
    "规格或图序",
    "内容或摘要",
    "评价日期",
    "追评",
    "采集时间",
    "核对结果",
    "原证据",
    "文件摘要",
    "核对依据",
    "同规格价格核对",
]
WIDTH = [22, 15, 19, 13, 38, 64, 18, 42, 28, 25, 26, 70, 42, 38]


def clean(v):
    return str(v if v is not None else "").strip()


def norm(v):
    return re.sub(r"\s+", " ", clean(v))


def require(ok, message):
    if not ok:
        raise ValueError(message)


def regular(file, limit=32 * 1024 * 1024):
    require(
        not file.is_symlink() and file.is_file() and file.stat().st_size <= limit,
        "Expected a bounded regular local file",
    )
    return file.read_bytes()


def valid_id(v):
    require(
        re.fullmatch("[0-9]{5,25}", v),
        "Invalid product ID. Use a text cell for long IDs.",
    )
    return v


def safe_text(fields):
    require(
        not re.search(
            r"(?<!\d)1[3-9]\d{9}(?!\d)|[\w.+-]+@[\w.-]+\.\w+|(?:https?://|cookie\s*[:=]|authorization\s*[:=]|订单号|收货地址|手机号|微信号)",
            " ".join(fields),
            re.I,
        ),
        "Redact personal or restricted data before import",
    )


def asset(base, name, digest="", expected=None):
    rel = Path(name)
    require(
        base
        and not base.is_symlink()
        and base.is_dir()
        and not rel.is_absolute()
        and ".." not in rel.parts
        and "\\" not in name,
        "Missing or unsafe image root/path",
    )
    path = base
    for part in rel.parts:
        path = path / part
        require(not path.is_symlink(), "Linked image rejected")
    require(path.resolve().is_relative_to(base.resolve()), "Path outside image root")
    b = regular(path)
    actual = sha256(b).hexdigest()
    require(not digest or actual == digest.lower(), "Image digest mismatch")
    with Image.open(io.BytesIO(b)) as im:
        require(
            im.format in {"JPEG", "PNG", "WEBP", "GIF", "AVIF"}
            and (min(im.size) > 1 or bool(expected and "slot" in expected))
            and im.width * im.height <= 45000000,
            "Unsupported image",
        )
        if expected:
            require(
                im.size == (expected["width"], expected["height"])
                and len(b) == expected["bytes"],
                "Manifest size mismatch",
            )
        im.load()
        if expected and "slot" in expected:
            from shopprism import quality

            slot = expected["slot"]
            slot["status"] = (
                "同组重复"
                if slot["duplicate"]
                else quality(im, expected["url"], actual)
            )
        return actual, fingerprint(im)


def row(pid, kind, sku, value, date="", more="", at="", digest=""):
    return [pid, kind, sku, value, date, more, at, digest, ""]


def sheet_rows(ws):
    for cells in ws.iter_rows():
        require(
            all(c.data_type not in ("f", "e") for c in cells),
            "Formulas and error cells are not supported",
        )
        if any(c.value is not None for c in cells):
            yield [clean(c.value) for c in cells]


def flat(rows):
    head = next(rows, [])
    require(
        len(set(head)) == len(head)
        and set(head) <= set(COLUMNS)
        and {"商品ID", "类别", "内容"} <= set(head),
        "Use the documented column names",
    )
    for i, values in enumerate(rows, 2):
        if not values:
            continue
        require(len(values) == len(head), "Column count mismatch")
        fields = dict(zip(head, values))
        yield str(i), [fields.get(k, "") for k in COLUMNS]


def exported(book, include_images):
    # Recover item identity only from the matching product link, never a row number.
    index = {}
    ws = book["竞品对照"]
    headers = next(sheet_rows(ws), [])
    require(
        len(headers) >= 14
        and headers[:2] == ["编号", "商品"]
        and headers[13] == "商品页",
        "Invalid product mapping",
    )
    for cells in ws.iter_rows(min_row=2):
        ref = cells[13].hyperlink
        require(
            ref
            and ref.target
            and cells[0].data_type == "s"
            and cells[1].data_type == "s",
            "Missing product link",
        )
        pid = item(ref.target)["id"]
        code = cells[0].value
        require(
            re.fullmatch("[A-Z]", code)
            and code not in index
            and pid not in [v[0] for v in index.values()],
            "Ambiguous ID",
        )
        index[code] = (pid, cells[1].value)
    for sheet, expected in [
        (
            "规格核价",
            [
                "商品",
                "编号",
                "归类",
                "选项原文",
                "同时选中",
                "页面原文",
                "价格（元）",
                "状态",
                "核价时间（原始记录）",
            ],
        ),
        (
            "评价编码",
            [
                "编号",
                "商品",
                "日期",
                "已购规格",
                "正文",
                "追评",
                "排除原因",
                "主题",
                "采样时间",
            ],
        ),
        (
            "图片索引",
            ["编号", "商品", "类别", "本地文件", "宽", "高", "来源", "SHA256"],
        ),
    ]:
        if sheet == "图片索引" and not include_images:
            continue
        rows = sheet_rows(book[sheet])
        require(next(rows, None) == expected, "Unknown workbook schema")
        for v in rows:
            ref, alias = (v[1], v[0]) if sheet == "规格核价" else (v[0], v[1])
            require(
                ref[:1] in index and index[ref[0]][1] == alias,
                "Mismatched item code or alias",
            )
            require(
                re.fullmatch(r"[A-Z](?:-[MD])?[0-9]{1,6}", ref),
                "Unrecognized evidence reference",
            )
            pid = index[ref[0]][0]
            if sheet == "规格核价":
                if v[7] == "待核":
                    continue
                require(
                    v[7] == "选中"
                    and selected_label(v[3], v[4].split(" / "), v[2] == "原页人工核价")
                    and price(v[5], manual=v[2] == "原页人工核价") == price(v[6])
                    and price(v[6]) is not None,
                    "Inconsistent selected price",
                )
                yield ref, row(pid, "规格价", v[3], v[6], at=v[8])
            elif sheet == "评价编码":
                yield ref, row(pid, "评价", v[3], v[4], v[2], v[5], v[8])
            else:
                require(
                    v[2] in ("主图", "详情")
                    and v[3].startswith(ref[0] + "-" + pid + "/" + v[2] + "/")
                    and re.fullmatch("[0-9a-f]{64}", v[7]),
                    "Image reference does not match item",
                )
                yield ref, row(pid, v[2], ref, v[3], digest=v[7])


def tables(data, ext, include_images):
    if ext == ".csv":
        yield from flat(csv.reader(io.StringIO(data.decode("utf-8-sig"), newline="")))
        return
    book = workbook_bytes(data)
    try:
        if "竞品对照" in book.sheetnames:
            yield from exported(book, include_images)
        else:
            require(len(book.worksheets) == 1, "Use one normalized sheet")
            yield from flat(sheet_rows(book.active))
    finally:
        book.close()


def workbook_bytes(data, *, review_xml=False):
    with ZipFile(io.BytesIO(data)) as archive:
        require(
            sum(f.file_size for f in archive.infolist()) <= 48 * 1024 * 1024
            and not any(
                f.lower().endswith("vbaproject.bin") for f in archive.namelist()
            ),
            "Oversized or macro-enabled workbook",
        )
        if review_xml:
            # Repair only the observed invalid character in worksheet text, in memory.
            changes = {}
            for name in archive.namelist():
                if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", name):
                    xml = archive.read(name)
                    if b"\x01" in xml:
                        changes[name] = re.sub(
                            rb"(<t(?: [^>]*)?>[^<]*</t>)",
                            lambda m: m[0].replace(b"\x01", b" "),
                            xml,
                        )
            if changes:
                buf = io.BytesIO()
                with ZipFile(buf, "w") as copy:
                    for info in archive.infolist():
                        copy.writestr(info.filename, changes.get(info.filename) or archive.read(info))
                data = buf.getvalue()
    book = load_workbook(
        io.BytesIO(data), read_only=False, data_only=False, keep_links=False
    )
    try:
        for ws in book.worksheets:
            require(
                ws.max_row <= 50001 and ws.max_column <= 80,
                "Workbook dimensions out of range",
            )
        return book
    except BaseException:
        book.close()
        raise


def manifests(data):
    doc = json.loads(data)
    pid = valid_id(clean(doc["itemId"]))
    require(
        doc["sourceBacked"] is True
        and doc["status"] in ("candidate", "verified")
        and doc.get("deliveryUsable", True) is True,
        "Incomplete or untrusted manifest",
    )
    require(
        doc.get("sourceUrl") and doc.get("requestedUrl") and doc.get("collectedAt"),
        "Incomplete manifest identity",
    )
    for k in ("sourceUrl", "requestedUrl"):
        if doc.get(k):
            # v4 strips the query from product URLs. Bind to itemId and check any retained ID.
            if doc["schemaVersion"] == 4 and doc[k] in (
                "https://detail.tmall.com/item.htm",
                "https://item.taobao.com/item.htm",
            ):
                continue
            require(item(doc[k])["id"] == pid, "Mismatched manifest URL")
    if doc["schemaVersion"] == 3:
        groups = [("detail-image", doc["images"], doc, "Image")]
    else:
        require(doc["schemaVersion"] == 4, "Unsupported manifest version")
        groups = [
            (v["assetType"], v["items"], v, "") for v in doc["assetGroups"].values()
        ]
        require(
            sorted(t for t, *_ in groups) == sorted(doc["requestedAssets"]),
            "Asset groups incomplete",
        )
    for kind, rows, g, infix in groups:
        if kind not in ("main-image", "detail-image"):
            continue
        n = len(rows)
        require(
            n
            and n == g["downloaded" + infix + "Count"]
            and g["failed" + infix + "Count"] == 0
            and not g.get("failures")
            and g["duplicate" + infix + "Count"] == len(g["duplicates"])
            and g["candidate" + infix + "Count"] == n + len(g["duplicates"]),
            "Unclosed media counts",
        )
        label, folder = (
            ("主图", "main_images") if kind == "main-image" else ("详情", "images")
        )
        for i, r in enumerate(rows, 1):
            require(
                r["index"] == i
                and Path(r["file"]).parent == Path(folder)
                and re.fullmatch("[0-9a-f]{64}", r["sha256"]),
                "Invalid image order or hash",
            )
            yield (
                str(i),
                row(
                    pid,
                    label,
                    str(i),
                    r["file"],
                    at=doc["collectedAt"],
                    digest=r["sha256"],
                ),
                r,
            )


def identity(pid, kind, sku, val, date, more):
    if kind == "规格价":
        require(
            sku and price(val) is not None and 0 <= price(val) < 1e12,
            "Missing label or ambiguous price",
        )
        return (pid, kind, norm(sku)), price(val)
    if kind == "评价":
        require(val or more, "Missing review")
        return (pid, kind, norm(sku), norm(date), norm(val), norm(more)), True
    return (pid, kind, norm(val)), True


def reference(run, pictures, reviews):
    base = {}
    st = status(run)
    for r in st["items"]:
        pid = r["id"]
        d = run / pid
        if "sku" in r["done"]:
            for i, v in enumerate(read(d / "skus.json"), 1):
                if price(v["price"]) is not None:
                    key, amount = identity(
                        pid, "规格价", v["label"], v["price"], "", ""
                    )
                    base.setdefault(key, []).append((amount, r["code"] + str(i)))
        if "reviews" in r["done"]:
            for i, v in enumerate(read(d / "reviews.json")["rows"], 1):
                if not (v.get("body") or v.get("more")):
                    continue
                key, _ = identity(
                    pid,
                    "评价",
                    v.get("sku"),
                    v.get("body"),
                    v.get("date"),
                    v.get("more"),
                )
                reviews.add(key, 0)
                base.setdefault(key, []).append((True, r["code"] + f"{i:03d}"))
        if "images" in r["done"]:
            m = read(d / "meta.json")
            for typ, kind, t in (("main", "主图", "M"), ("detail", "详情", "D")):
                for i, v in enumerate(m[typ], 1):
                    digest, fp = asset(d, v["file"], v.get("sha256"))
                    pictures.register(
                        (pid, kind, digest), image_key(v.get("src")), i, fp
                    )
                    base.setdefault((pid, kind, digest), []).append(
                        (True, r["code"] + f"-{t}{i:02d}")
                    )
    return st, base


def reconcile(files, root=None, run=None):
    from shopprism import prepare, recognized

    reviews, pictures = Reviews(), Pictures()
    state, base = None, {}
    if run:
        require(
            not run.is_symlink() and not (run / ".round.lock").exists(), "Use idle run"
        )
        state, base = reference(run, pictures, reviews)
    allowed = {p["id"] for p in state["items"]} if state else None
    pending = []
    photos = {}
    shop = []
    stocks = []
    for n, path in enumerate(files, 1):
        data = regular(path)
        ext = path.suffix.lower()
        filehash = sha256(data).hexdigest()
        require(
            ext in (".csv", ".xlsx", ".json"), "Expected CSV, XLSX or supported JSON"
        )
        media = ext == ".json"
        doc = json.loads(data) if media else None
        tag = f"S{n:02d} "
        if recognized(doc):
            if allowed:
                require(
                    clean(doc["meta"]["id"]) in allowed, "Item outside original plan"
                )
            name = tag + "ShopPrism"
            location, stream, inventory, source = prepare(doc, path, run, name)
            stocks.extend(inventory)
            shop.append(dict(source, source=name, fileSHA256=filehash))
        else:
            name = tag + ("素材清单" if media else ext[1:].upper())
            location = path.parent if media else root
            stream = (
                manifests(data)
                if media
                else ((key, v, None) for key, v in tables(data, ext, root is not None))
            )
            inventory = []
        before = len(pending)
        for key, fields, expected in stream:
            pid, kind, sku, val, date, more, at, digest, channel = fields
            require(
                channel
                in ("", "淘宝桌面版", "本地表格", "本地图片", "授权导出", "ShopPrism"),
                "Unknown source label",
            )
            valid_id(pid)
            require(not allowed or pid in allowed, "Item outside original plan")
            require(
                kind in KINDS
                and (not more or kind == "评价")
                and (val or (kind == "评价" and more))
                and all(isinstance(v, str) and len(v) <= 12000 for v in fields),
                "Bad or empty record",
            )
            safe_text(fields[2:7])
            why = "同商品、完整规格与金额核对" if kind == "规格价" else "商品与原文核对"
            if kind in ("主图", "详情"):
                require(bool(sku), "Supply image index in 规格")
                val, fp = asset(location, val, digest, expected)
                m = re.fullmatch(r"(?:[A-Z]-[DM])?(\d{1,5})", sku)
                url = image_key((expected or {}).get("url"))
                group = (pid, kind, val)
                if group not in photos:
                    require(len(photos) < 2000, "Split large image batches")
                    photos[group] = (set(), int(m[1]) if m else None, fp)
                if url:
                    photos[group][0].add(url)
                amount = True
            else:
                group, amount = identity(pid, kind, sku, val, date, more)
                if kind == "评价":
                    reviews.add(group, n)
            record = [
                name + (" · " + channel if channel else ""),
                key,
                pid,
                kind,
                sku,
                val,
                date,
                more,
                at or "时间未提供",
                "",
                "",
                filehash,
                why,
                "",
            ]
            pending.append((group, amount, record))
            require(len(pending) + len(stocks) <= 50000, "Too many rows")
        require(
            len(pending) > before
            or inventory
            or (recognized(doc) and source["missing"]),
            "No applicable rows in source",
        )
    require(pending or stocks or shop, "No inputs")
    # A table and an extension export can have the same bytes, but only one
    # knows the object URL. Collect all corroboration before classifying either.
    matches = {}
    for key in sorted(photos, key=lambda k: (len(photos[k][0]) != 1, k)):
        urls, position, fp = photos[key]
        url = next(iter(urls)) if len(urls) == 1 else ""
        matches[key] = pictures.group(key, url, position, fp)
    resolved = {}
    for group, refs in base.items():
        if group[1] == "评价":
            group, _ = reviews.group(group)
        resolved.setdefault(group, []).extend(refs)
    found = {}
    amounts = {}
    price_rows = []
    rows = []
    for group, amount, record in pending:
        kind = record[3]
        if kind == "评价":
            group, record[-2] = reviews.group(group)
        if kind in ("主图", "详情"):
            group, record[-2] = matches[group]
        prev = resolved.get(group, [])
        link = " / ".join(ref for _, ref in prev)
        signature = (group, amount)
        if signature in found:
            other = found[signature]
            link = other[0] + " " + other[1]
            action = "输入重复"
        elif prev:
            action = "已对上" if any(x == amount for x, _ in prev) else "价格冲突"
        else:
            action = "补充待核"
            if kind == "评价" and "多个候选" not in record[-2]:
                record[-2] = "未找到唯一对应的原评价"
        record[9:11] = [action, link]
        rows.append(record)
        found.setdefault(signature, record)
        if kind == "规格价":
            amounts.setdefault(group, {x for x, _ in prev}).add(amount)
            price_rows.append((group, record))

    prices = {}
    for group, values in amounts.items():
        labels = " / ".join(
            f"{value:.2f}" if round(value, 2) == value else str(value)
            for value in sorted(values)[:16]
        )
        prices[group] = (
            ("价格冲突 · " if len(values) > 1 else "单一价格 · ")
            + labels
            + (" 等" if len(values) > 16 else "")
        )
    for group, record in price_rows:
        record[-1] = prices[group]
        if len(amounts[group]) > 1 and record[9] == "补充待核":
            record[9] = "价格冲突"
    return dict(
        version="1.6",
        shopprism=shop,
        shopSku=stocks,
        route=route(state, "local", True),
        summary=dict(Counter(r[9] for r in rows)),
        kinds=dict(Counter(r[3] for r in rows)),
        columns=HEAD,
        rows=rows,
    )


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--run", type=Path)
    p.add_argument("--input", type=Path, action="append", required=True)
    p.add_argument("--image-root", type=Path)
    p.add_argument("--output", type=Path, required=True)
    opts = p.parse_args()
    dest = opts.output
    require(
        not dest.exists()
        and not dest.is_symlink()
        and (not opts.run or opts.run.resolve() not in dest.resolve().parents),
        "Use a new folder outside the run",
    )
    result = reconcile(opts.input, opts.image_root, opts.run)
    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as tmp:
        stage = Path(tmp) / "local"
        stage.mkdir()
        write(stage / "来源核对.json", result)
        from deliver import workbook

        workbook(stage / "来源核对.xlsx", None, [], {}, result)
        require(not dest.exists() and not dest.is_symlink(), "New directory required")
        stage.rename(dest)
    print(
        json.dumps(
            {
                k: v
                for k, v in result.items()
                if k not in ("columns", "rows", "shopSku")
            },
            ensure_ascii=False,
            indent=2,
        )
    )


if __name__ == "__main__":
    os.umask(0o077)
    main()
