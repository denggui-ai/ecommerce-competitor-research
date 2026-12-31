"""Convert one authorized ShopPrism export locally. No browser, profile or network access."""

import argparse
import io
import json
import os
import re
import stat
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image

from data import write, EMPTY_REVIEWS, at, price, selected_label
from ego import item
from intake import (
    clean,
    norm,
    regular,
    require,
    row,
    safe_text,
    sheet_rows,
    valid_id,
    workbook_bytes,
)
from matching import image_key

SCHEMA = "shopprism.export/1"
KINDS = {"主图": "主图", "详情图": "详情"}
FILE = re.compile(r"(主图|详情图)_([0-9]{1,4})\.(jpg|jpeg|webp|png|avif|gif)", re.I)
HEAD = [
    "来源",
    "商品 ID",
    "原序号",
    "SKU ID",
    "完整规格",
    "标价（元）",
    "优惠价（元）",
    "库存",
    "核对口径",
    "采集时间",
    "选项性质",
    "价格等级",
    "可参考标价（元）",
    "可核对优惠价（元）",
]
WIDTH = [20, 20, 10, 20, 45, 14, 14, 10, 37, 30, 16, 22, 21, 23]


def number(v):
    s = clean(v)
    require(re.fullmatch(r"\d{1,7}", s), "Expected a count")
    return int(s)


def amount(v):
    s = clean(v)
    if re.fullmatch(r"[￥¥]?\s*\d{1,9}(?:\.\d{1,2})?", s):
        value = float(s.lstrip("￥¥"))
        return value if value > 0 else None
    return None


def label(v):
    return re.sub(r"^颜色分类\s*[:：]\s*", "", clean(v))


def fields(book, name, head):
    rows = sheet_rows(book[name])
    require(next(rows, None) == head.split("|"), "Unexpected columns in " + name)
    return list(rows)


def index(book, name, head):
    values = fields(book, name, head)
    require(len(dict(values)) == len(values), "Repeated overview key")
    return dict(values)


def source_book(path, receipt, key):
    require(path.suffix.lower() == ".xlsx", "Use an original XLSX")
    data = regular(path)
    receipt[key] = sha256(data).hexdigest()
    return workbook_bytes(data, review_xml=key == "reviews")


NOTICE = re.compile(
    r"(主图|详情图)_([0-9]{1,4})\.(jpg|jpeg|webp|png|avif|gif)\(请自行下载\)\.txt", re.I
)


CROP = re.compile(
    r"https://img\.alicdn\.com/imgextra/i\d/\d{1,24}/[A-Za-z0-9]{1,128}"
    r"~crop,[0-9]{1,6},[0-9]{1,6},([1-9][0-9]{0,5}),([1-9][0-9]{0,5})~_!![0-9]{1,24}\.jpg"
)


def source_url(url):
    # Only retain static addresses. Extra hosts never become cross-host match keys.
    if isinstance(url, str) and (crop := CROP.fullmatch(url)):
        return int(crop[1]) * int(crop[2]) <= 45000000
    # Validate the path locally. Keep the exact exported URL in the evidence.
    if (isinstance(url, str) and url.startswith("https://img.alicdn.com/")
            and url.endswith(".gif?getAvatar=1")):
        url = url.removesuffix("?getAvatar=1")
    if not isinstance(url, str) or not re.fullmatch(
        r"https://(?:img|gtms01|gw)\.alicdn\.com/[a-zA-Z0-9/_!.@=-]{1,480}", url
    ):
        return False
    return bool(image_key("https://img.alicdn.com" + urlsplit(url).path))


def quality(im, url, digest):
    """Identify non-content without discarding the original or changing its ordinal."""
    if getattr(im, "is_animated", False):
        return "待看动图"
    w, h = im.size
    if min(w, h) == 1 or (min(w, h) <= 10 and max(w, h) <= 32):
        return "微小占位"
    if digest == "40bedf197e2c2661a07c34446551e0efed65a9f4b348146c0edad9679ad75770" or (
        urlsplit(url).path.rsplit("/", 1)[-1]
        == "O1CN01VHjokM1IcenYZ1O1Q_!!6000000000914-2-tps-1125-231.png"
        and 4.7 < w / h < 5.1
    ):
        return "平台提醒"
    if "A" in im.getbands() and im.getchannel("A").getextrema()[1] == 0:
        return "全透明图"
    ranges = im.getextrema()
    if im.mode in ("RGB", "L", "RGBA"):
        if im.mode == "L":
            ranges = (ranges,)
        if all(lo == hi for lo, hi in ranges):
            return "纯色空图"
    if w >= 10 * h and h <= 96:
        lo, hi = im.convert("L").getextrema()
        if hi - lo < 128:
            return "装饰窄条"
    return "可用"


def classify(spec):
    s = re.sub(r"\s+", "", spec)
    ad = r"(?:今日下单|质量保障|破损包赔|官方正品|售后无忧|质保无忧|收藏加购|有限发货|优先发货|关注店铺|正品保障|拍下优先发货|请勿拍|勿拍|联系客服|非卖品|展示专用)"
    if re.fullmatch(r"(?:" + ad + r"|[【】★/，,。！!+、\-（）()])+", s) and re.search(
        ad, s
    ):
        return "宣传/提示"
    if re.search(r"请勿拍|非卖品|展示专用|仅供展示|勿下单", s):
        return "疑似占位"
    return "商品选项"


def materialize(files, links, stage, receipt):
    """Never extract members by supplied path. Only generated, numbered image paths."""
    output = {}
    notices = {}
    total = 0
    for i, path in enumerate(files, 1):
        data = regular(path, 256 * 1024**2)
        receipt["images" + str(i)] = sha256(data).hexdigest()
        with ZipFile(io.BytesIO(data)) as z:
            require(0 < len(z.infolist()) <= 500, "Empty or oversized media archive")
            for ent in z.infolist():
                notice = NOTICE.fullmatch(ent.filename)
                mt = notice or FILE.fullmatch(ent.filename)
                total += ent.file_size
                require(
                    mt
                    and not stat.S_ISLNK(ent.external_attr >> 16)
                    and 0 < ent.file_size <= 32 * 1024**2
                    and total <= 384 * 1024**2
                    and not ent.flag_bits & 1,
                    "Unsafe or unexpected ZIP member",
                )
                kind, idx, ext = mt.groups()
                key = (kind, int(idx))
                require(
                    key in links and key not in output
                    and (key not in notices or (not notice and notices[key] < i)),
                    "Image order or group mismatch",
                )
                if notice:
                    notices[key] = i
                    require(
                        ent.file_size <= 1024
                        and z.read(ent).decode("utf-8-sig").strip() == links[key],
                        "Mismatched download notice",
                    )
                    continue
                raw = z.read(ent)
                # Never use an extension's suggestion to choose arbitrary output paths.
                with Image.open(io.BytesIO(raw)) as im:
                    width, height = im.size
                    if crop := CROP.fullmatch(links[key]):
                        require(im.size == tuple(map(int, crop.groups())), "Crop size mismatch")
                    require(
                        0 < min(width, height)
                        and width * height <= 45000000
                        and im.format in ("JPEG", "PNG", "WEBP", "GIF", "AVIF"),
                        "Unknown or oversized image",
                    )
                    im.load()
                    ext = "jpg" if im.format == "JPEG" else im.format.lower()
                filename = f"{kind}/{kind}_{key[1]:02d}.{ext}"
                (stage / kind).mkdir(exist_ok=True)
                with (stage / filename).open("xb") as f:
                    f.write(raw)
                output[key] = dict(
                    n=key[1],
                    label=kind,
                    file=filename,
                    url=links[key],
                    dimensions=[width, height],
                    bytes=len(raw),
                    sha256=sha256(raw).hexdigest(),
                )
    return [output[k] for k in links if k in output]


def convert(opts, stage):
    receipt = {}
    b = source_book(opts.product, receipt, "product")
    try:
        info = index(b, "商品概览", "字段|值")
        pid = valid_id(info["商品ID"])
        require(pid == opts.id == item(info["商品链接"])["id"], "Incorrect product ID")
        meta = dict(
            id=pid,
            url=item(info["商品链接"])["url"],
            title=info["商品标题"],
            shop=info["店铺名称"],
            platform=info["平台"],
            collected=opts.at,
            source="ShopPrism",
        )
        sku = []
        if "SKU明细" in b.sheetnames:
            for no, sid, spec, base, promo, stock, _ in fields(
                b, "SKU明细", "序号|SKU ID|规格组合|价格|优惠价|库存|规格图"
            ):
                sku.append(
                    dict(
                        n=number(no),
                        sid=sid if re.fullmatch(r"[0-9]{5,24}", sid) else "",
                        label=label(spec),
                        regular=amount(base),
                        promo=amount(promo),
                        **(
                            {"invalidPromo": True}
                            if clean(promo) and not amount(promo)
                            else {}
                        ),
                        stock=number(stock) if stock else None,
                    )
                )
        require(len(sku) == number(info["SKU数量"]), "SKU count mismatch")
        links = {}
        if opts.images:
            for kind, n, url in fields(b, "素材链接", "类型|序号|原图/视频链接"):
                if kind not in KINDS:
                    continue
                key = kind, number(n)
                require(
                    key not in links and source_url(url),
                    "Unknown or duplicate image URL/index",
                )
                links[key] = url
            for k in KINDS:
                require(
                    [n for kind, n in links if kind == k]
                    == list(range(1, number(info[k + "数量"]) + 1)),
                    "Incomplete product image list",
                )
    finally:
        b.close()
    reviews = []
    if opts.reviews:
        b = source_book(opts.reviews, receipt, "reviews")
        try:
            summary = index(b, "评价汇总", "指标|数值")
            require(
                all(summary[k] == info[k] for k in ("商品ID", "平台", "商品标题")),
                "Review/product mismatch",
            )
            for no, _, dt, _, spec, text, *_ in fields(
                b,
                "评价明细",
                "序号|用户名|初评时间|评价类型|SKU|评价内容|晒图数|视频|有用数|商家回复/追评|晒图链接",
            ):
                reviews.append(
                    dict(n=number(no), date=dt, label=label(spec), body=text)
                )
            require(
                len(reviews) == number(summary["导出评价条数"]), "Review count mismatch"
            )
        finally:
            b.close()
    if getattr(opts, "review_record", None):
        prior = json.loads(regular(opts.review_record))
        require(
            prior.get("schema") == SCHEMA
            and prior["meta"] == meta
            and prior["sku"] == sku
            and prior["exports"]["product"] == receipt["product"]
            and re.fullmatch("[0-9a-f]{64}", prior["exports"]["reviews"]),
            "Only reuse sanitized reviews bound to the same product export and timestamp",
        )
        reviews = [
            {k: row[k] for k in ("n", "date", "label", "body")}
            for row in prior["reviews"]
        ]
        receipt["reviews"] = prior["exports"]["reviews"]
    images = materialize(opts.images, links, stage, receipt)
    saved = {(v["label"], v["n"]) for v in images}
    # Only the explicit field whitelist survives conversion. No nicknames, links to
    # buyer photos, derived scores or ambiguous merchant replies.
    doc = dict(
        schema=SCHEMA,
        meta=meta,
        sku=sku,
        reviews=reviews,
        images=images,
        display=amount(info.get("价格")),
        reviewCount=clean(info.get("评价数", "")),
        imageCounts={k: number(info[k + "数量"]) for k in KINDS} if opts.images else {},
        missing=[
            dict(label=k, n=n, url=url)
            for (k, n), url in links.items()
            if (k, n) not in saved
        ],
        exports=receipt,
    )
    return doc


def recognized(doc):
    return isinstance(doc, dict) and (
        doc.get("schema") == SCHEMA
        or (
            "schema" not in doc
            and isinstance(doc.get("meta"), dict)
            and str(doc["meta"].get("source", "")).startswith("ShopPrism ")
            and all(k in doc for k in ["sku", "reviews", "images", "checks", "exports"])
        )
    )


def prepare(doc, path, run, tag):
    """Recompute identity and decisions even for previously checked local records."""
    meta = doc["meta"]
    pid = valid_id(clean(meta["id"]))
    at = clean(meta["collected"])
    platform = meta["platform"]
    require(
        platform in ("淘宝", "天猫", "淘宝网")
        and item(meta["url"])["id"] == pid
        and norm(meta["title"])
        and norm(meta["shop"]),
        "Incomplete ShopPrism identity",
    )
    require(
        re.fullmatch(r"\d{4}-\d{2}-\d{2}[ T][0-9:.+ Z–GMT-]{4,45}", at),
        "Supply original local time",
    )
    safe_text([meta["title"], meta["shop"], at])
    if run and (run / pid / "meta.json").is_file():
        original = json.loads(regular(run / pid / "meta.json"))
        require(
            str(original["id"]) == pid
            and all(norm(original[k]) == norm(meta[k]) for k in ("shop", "title")),
            "Shop or title changed. Inspect original and new batch separately.",
        )
    legacy = doc.get("schema") != SCHEMA
    base = path.parent.parent if legacy else path.parent
    if legacy:
        require(
            path.parent.name == "数据核对" and not path.parent.is_symlink(),
            "Use the original checked export folder",
        )
        checks = doc["checks"]
        require(
            checks["SKU"] == len(doc["sku"])
            and all(
                checks["imageGroups"][k]
                == sum(1 for x in doc["images"] if x["label"] == k)
                for k in KINDS
            ),
            "Checked export incomplete",
        )
    require(
        len(doc["sku"]) <= 5000
        and len(doc["reviews"]) <= 5000
        and len(doc["images"]) <= 500,
        "Split large batches",
    )
    stock_rows = []
    stream = []
    seen_ids, seen_specs = set(), set()
    for n, v in enumerate(doc["sku"], 1):
        require(n == v["n"], "Invalid SKU order")
        sid = clean(v["sid"])
        spec = label(v["label"])
        safe_text([spec])
        require(len(spec) <= 1000, "Invalid SKU")
        regular_price, promo = amount(v["regular"]), amount(v["promo"])
        stock = number(v["stock"]) if clean(v["stock"]) else None
        nature = classify(spec)
        tier = "待核"
        reference = offer = None
        if (
            not re.fullmatch(r"[0-9]{5,24}", sid)
            or not spec
            or "…" in spec
            or "..." in spec
        ):
            sid = ""
            why = "规格或编号不完整，未核价"
        else:
            require(
                sid not in seen_ids and norm(spec) not in seen_specs,
                "Ambiguous SKU mapping",
            )
            seen_ids.add(sid)
            seen_specs.add(norm(spec))
            if nature != "商品选项":
                why = "宣传或占位，排除比价"
                tier = "排除"
            elif stock == 0:
                why = "零库存，不参与比价"
                tier = "排除"
            elif stock is None:
                why = "库存未知，待核"
            elif not regular_price:
                why = "缺有效标价，待核"
            elif (
                v.get("invalidPromo")
                or (clean(v["promo"]) and not promo)
                or (promo and promo > regular_price)
            ):
                why = "优惠价异常，待核"
            elif promo is None:
                tier = "仅标价参考"
                why = "未取得优惠价，不按成交价比较"
                reference = regular_price
            else:
                tier = "优惠展示价"
                why = "优惠价，未核实成交"
                reference, offer = regular_price, promo
                stream.append(
                    ("SKU-" + str(n), row(pid, "规格价", spec, str(promo), at=at), None)
                )
        stock_rows.append(
            [
                tag,
                pid,
                str(n),
                sid,
                spec,
                regular_price,
                promo,
                stock,
                why,
                at,
                nature,
                tier,
                reference,
                offer,
            ]
        )
    for n, v in enumerate(doc["reviews"], 1):
        require(v["n"] == n, "Invalid review order")
        spec, body, dt = label(v["label"]), clean(v["body"]), clean(v["date"])
        safe_text([spec, dt, body])
        if body and body not in EMPTY_REVIEWS:
            stream.append(
                ("R-" + str(n), row(pid, "评价", spec, body, dt, at=at), None)
            )
    counts = dict.fromkeys(KINDS, 0)
    totals = doc.get("imageCounts", {})
    gaps = doc.get("missing", [])
    require(
        isinstance(totals, dict) and isinstance(gaps, list) and len(gaps) <= 500,
        "Invalid image coverage",
    )
    if totals:
        require(
            set(totals) == set(KINDS)
            and all(type(n) is int and 0 <= n <= 500 for n in totals.values())
            and sum(totals.values()) <= 500,
            "Invalid image counts",
        )
    else:
        require(not gaps, "Missing expected image counts")
    slots = []
    seen = set()
    last = dict.fromkeys(KINDS, 0)
    for g in gaps:
        k, n = g["label"], g["n"]
        require(
            k in KINDS
            and type(n) is int
            and 1 <= n <= totals[k]
            and (k, n) not in seen
            and source_url(g["url"]),
            "Invalid missing image identity",
        )
        seen.add((k, n))
        slots.append(dict(label=k, n=n, status="未下载", url=g["url"]))
    hashes = set()
    for v in doc["images"]:
        kind = v["label"]
        counts[kind] += 1
        n = v["n"]
        require(
            type(n) is int
            and last[kind] < n <= totals.get(kind, counts[kind])
            and (kind, n) not in seen,
            "Image order or duplicate",
        )
        seen.add((kind, n))
        last[kind] = n
        filename = v["file"]
        m = FILE.fullmatch(Path(filename).name)
        require(
            n == v["n"]
            and m
            and m[1] == kind
            and int(m[2]) == n
            and filename == kind + "/" + m[0]
            and source_url(v["url"])
            and (not (crop := CROP.fullmatch(v["url"]))
                 or tuple(v["dimensions"]) == tuple(map(int, crop.groups())))
            and re.fullmatch("[a-f0-9]{64}", v["sha256"]),
            "Invalid ShopPrism image identity",
        )
        slot = dict(
            label=kind,
            n=n,
            url=v["url"],
            sha256=v["sha256"],
            status="待核",
            duplicate=(kind, v["sha256"]) in hashes,
        )
        hashes.add((kind, v["sha256"]))
        slots.append(slot)
        expected = {
            "slot": slot,
            "width": v["dimensions"][0],
            "height": v["dimensions"][1],
            "bytes": v["bytes"],
            "url": v["url"],
        }
        stream.append(
            (
                kind + "-" + str(n),
                row(pid, KINDS[kind], str(n), filename, at=at, digest=v["sha256"]),
                expected,
            )
        )
    if totals:
        require(len(seen) == sum(totals.values()), "Unaccounted image positions")
    return (
        base,
        stream,
        stock_rows,
        dict(
            itemId=pid,
            at=at,
            images=counts,
            expectedImages=totals or counts,
            slots=sorted(slots, key=lambda r: (list(KINDS).index(r["label"]), r["n"])),
            missing=len(gaps),
            referencePrices=sum(r[12] is not None for r in stock_rows),
            marketing=sum(r[10] != "商品选项" for r in stock_rows),
            sku=len(stock_rows),
            priced=sum(1 for s in stream if s[1][1] == "规格价"),
            reviewsExported=len(doc["reviews"]),
            reviewsWithText=sum(1 for s in stream if s[1][1] == "评价"),
        ),
    )


def manual_prices(folder, doc, digest, rows, wanted):
    """Read an explicitly requested same-batch receipt, never edit browser records."""
    from datetime import datetime
    from sources import LIMITS

    records = json.loads(regular(folder / "逐项选中.json", 128 * 1024))
    require(isinstance(records, list) and 0 < len(records) <= LIMITS["variants"],
            "Expected 1..3 manual selections")
    source = records[0]["sourceHash"]
    if source != digest:
        # A refreshed image export has different bytes. Keep the original binding.
        original = regular(folder / "核价原表.json")
        old = json.loads(original)
        require(sha256(original).hexdigest() == source
                and all(old[k] == doc[k] for k in ("schema", "meta", "sku", "reviews", "display")),
                "Manual receipt does not match this batch")
        links = {(v["label"], v["n"]): v for v in doc["images"] + doc["missing"]}
        for v in old["images"] + old["missing"]:
            now = links.get((v["label"], v["n"]))
            # A prior local import may have omitted this suffix on an identical GIF.
            require(now and ("sha256" not in v or now.get("sha256") == v["sha256"]),
                    "Original image identity changed")
            if now["url"] != v["url"]:
                require(v.get("sha256") and v["url"].endswith(".gif")
                        and now["url"] == v["url"] + "?getAvatar=1",
                        "Original image identity changed")
    checked = {}
    for r in records:
        n = r["originalRow"]
        require(type(n) is int and n in wanted and n not in checked and 1 <= n <= len(rows),
                "Check manual selection row")
        row = rows[n-1]
        values = r["selected"]
        require(r["sourceHash"] == source and all(r[k] == doc["meta"][k] for k in ("id", "shop", "title"))
                and row[3] == r["sid"] and row[4] == r["label"] and row[12] is not None
                and selected_label(r["label"], values, True)
                and isinstance(r["price"], str) and price(r["price"], manual=True) == r["amount"]
                and (r["amount"] == row[13] or ("优惠前" not in r["price"] and r["amount"] == row[12]))
                and type(r["amount"]) in (int, float)
                and datetime.fromisoformat(r["at"].replace("Z", "+00:00")).tzinfo and at(r["at"]),
                "Inconsistent manual selection or price")
        safe_text([*values, r["price"]])
        if len(values) == 2 and values[1] == row[4]:
            # The page can show a common group above all variants, absent in the export.
            require(not any(selected_label(s[4], [values[0]], True) for s in rows) and all(
                v["selected"] == [values[0], v["label"]] for v in records
            ), "Unconfirmed extra selection")
        if "优惠前" in r["price"]:
            require(price(r["price"].split("优惠前")[-1]) == row[12], "List price mismatch")
        checked[n] = dict(manual=True, verified=True, **{
            k: r[k] for k in ("id", "originalRow", "sid", "label", "selected", "price", "at", "sourceHash")
        })
    return source, [checked[n] for n in wanted if n in checked]


def report_input(spec, inputs, evidence, raw, market):
    """Explicit named supplement. Never write invented browser data into a run."""
    idx = spec.get("shopInput")
    if idx is None:
        return None
    require(
        type(idx) is int
        and 1 <= idx <= len(inputs)
        and not spec.get("sample")
        and not spec.get("sku"),
        "Select one ShopPrism input, without browser SKU references",
    )
    path = inputs[idx - 1]
    data = regular(path)
    doc = json.loads(data)
    pid = spec["id"]
    name = f"S{idx:02d} ShopPrism"
    source = next((s for s in evidence["shopprism"] if s["source"] == name), None)
    require(
        source
        and source["itemId"] == pid
        and sha256(data).hexdigest() == source["fileSHA256"]
        and doc.get("schema") == SCHEMA,
        "Use a reconciled matching ShopPrism export",
    )
    require(
        not any(
            (raw / pid / q).exists() for q in ("meta.json", "skus.json", "reviews.json")
        ),
        "Keep existing primary evidence and compare supplements separately",
    )
    m = doc["meta"]
    if market:
        card = next((r for r in market["rows"] if r["id"] == pid), None)
        require(
            card
            and all(
                not card[k] or norm(card[k]) == norm(m[k]) for k in ("shop", "title")
            ),
            "Confirm product and shop against the market snapshot",
        )
    stocks = [v for v in evidence["shopSku"] if v[0] == name and v[1] == pid]
    slotmap = {(v["label"], v["n"]): v["status"] for v in source["slots"]}
    meta = dict(
        id=pid,
        url=item(m["url"])["url"],
        at=source["at"],
        shop=clean(m["shop"]),
        title=clean(m["title"]),
        count=clean(doc.get("reviewCount", "")),
        sku=[r[4] for r in stocks if r[10] == "商品选项"],
        price="",
        params="",
        main=[{} for _ in range(source["expectedImages"]["主图"])],
        detail=[{} for _ in range(source["expectedImages"]["详情图"])],
    )
    require(
        not meta["count"] or re.fullmatch(r"[0-9.,万千亿+\s条]+", meta["count"]),
        "Bad review counter",
    )
    if amount(doc.get("display")):
        meta["price"] = f"扩展概览 ¥{amount(doc['display']):.2f}"
    for a in doc["images"]:
        status = slotmap[a["label"], a["n"]]
        field = "main" if a["label"] == "主图" else "detail"
        meta[field][a["n"] - 1] = dict(
            file=a["file"],
            sha256=a["sha256"],
            src=a["url"],
            w=a["dimensions"][0],
            h=a["dimensions"][1],
            status=status,
        )
    reviews = dict(
        id=pid,
        at=source["at"],
        order=spec.get("reviewOrder", "扩展导出原序"),
        status=spec.get("reviewStop", "仅导出样本，未核全量"),
        rows=[
            dict(
                date=clean(r["date"]),
                sku=label(r["label"]),
                body=clean(r["body"]),
                more="",
            )
            for r in doc["reviews"]
        ],
    )
    from assist import patch

    digest, manual = source["fileSHA256"], []
    if spec.get("manualPrices") is True:
        digest, manual = manual_prices(path.parent, doc, digest, stocks, spec.get("verifyRows", []))
    patch(raw, meta, reviews, stocks, digest, doc.get("missing", []))
    if manual:
        from sources import LIMITS
        checked = meta.get("checked", []) + manual
        require(len(checked) == len({norm(v["label"]) for v in checked}) <= LIMITS["variants"],
                "Duplicate or excessive selected prices")
        meta["checked"] = checked
    return path.parent, meta, reviews, stocks, name


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--id", required=True)
    cli.add_argument("--product", type=Path, required=True)
    group = cli.add_mutually_exclusive_group()
    group.add_argument("--reviews", type=Path)
    group.add_argument(
        "--review-record",
        type=Path,
        help="Use same-batch sanitized ShopPrism.json for initial reviews",
    )
    cli.add_argument("--images", type=Path, action="append", default=[])
    cli.add_argument(
        "--at", required=True, help="Original collection time with timezone"
    )
    cli.add_argument("--run", type=Path)
    cli.add_argument("--output", type=Path, required=True)
    args = cli.parse_args()
    dest = args.output
    require(
        not dest.exists()
        and not dest.is_symlink()
        and (not args.run or args.run.resolve() not in dest.resolve().parents),
        "Use a fresh directory outside the run",
    )
    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as tmp:
        stage = Path(tmp) / "bundle"
        stage.mkdir()
        doc = convert(args, stage)
        f = stage / "ShopPrism.json"
        write(f, doc)
        from intake import reconcile

        result = reconcile([f], run=args.run)
        require(not dest.exists() and not dest.is_symlink(), "Output exists")
        stage.rename(dest)
        print(
            json.dumps(
                {"source": result["shopprism"], "summary": result["summary"]},
                ensure_ascii=False,
            )
        )


if __name__ == "__main__":
    os.umask(0o077)
    main()
