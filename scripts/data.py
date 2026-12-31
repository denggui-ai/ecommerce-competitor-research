"""Normalize a local research run. No network access or browser state."""

from collections import Counter
from datetime import datetime, timezone, timedelta
from statistics import median
from bisect import bisect_right
import json
import re
import hashlib
from decimal import Decimal
from PIL import Image
from ego import item


def read(p):
    return json.loads(p.read_text(encoding="utf-8"))


def write(p, data):
    with p.open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2, allow_nan=False)


def at(value):
    stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return stamp.astimezone(timezone(timedelta(hours=8))).strftime("%Y-%m-%d %H:%M +08")


def price(s, *, manual=False):
    # A second unlabeled amount may be a list price or a different option.
    # Never collapse adjacent numeric tokens into a single price.
    number = r"\d{1,10}(?:\.\d{1,4})?"
    text = str(s).strip()
    amount = rf"[¥￥]?\s*({number})"
    match = re.fullmatch(amount, text)
    if not match:
        match = re.fullmatch(
            rf"(?:店铺优惠后|优惠后|补贴后|平台加补后|秒杀价|活动价|券后价)\s*{amount}\s*优惠前\s*{amount}",
            text,
        )
    return float(match[1]) if match else None


def selected_label(label, values, manual=False):
    if not label or not isinstance(values, list) or not values:
        return False
    if not manual:
        return label in values
    if not all(isinstance(x, str) and x.strip() for x in values):
        return False
    parts = label.split(" / ")
    return (len(parts) == len(values) and all(
        part == value or re.fullmatch(r"[^:：/]{1,24}[:：]" + re.escape(value), part)
        for part, value in zip(parts, values)
    )) or (len(values) == 2 and label == values[1] and label != values[0])


def paid(s):
    m = re.fullmatch(r"(\d+(?:\.\d+)?)(万?)\+?人付款", re.sub(r"\s+", "", s))
    if m:
        return int(Decimal(m[1]) * (10000 if m[2] else 1))


def market(src, notes):
    rows = {}
    # For pre-report checks only the original cards and prices are needed.
    cut = notes["bands"] if notes is not None else []
    if notes is not None and (
        not cut
        or cut != sorted(set(cut))
        or not all(isinstance(x, (int, float)) and 0 < x < 1e12 for x in cut)
    ):
        raise ValueError("Use increasing positive price thresholds")
    labs = (
        [f"低于 {cut[0]}"]
        + [f"{x} 至不足 {y}" for x, y in zip(cut, cut[1:])]
        + [f"{cut[-1]} 及以上"]
    ) if cut else ["待分档"]
    notes = notes or {}
    for r in src["rows"]:
        pid = r["id"]
        if not re.fullmatch("[0-9]{5,25}", str(pid)) or pid != r["nodeID"]:
            raise ValueError(f"Verify search row {r['n']} ID")
        if pid in rows:
            continue
        if r["source"] not in (
            "item.taobao.com",
            "detail.tmall.com",
            "click.simba.taobao.com",
            "mclick.simba.taobao.com",
        ):
            raise ValueError(f"Verify search row {r['n']} source")
        host = (
            "detail.tmall.com"
            if r["source"] == "detail.tmall.com"
            else "item.taobao.com"
        )
        p = price(r["price"])
        photo = r.get("pic", "")
        rows[pid] = dict(
            n=r["n"],
            id=pid,
            title=r["title"],
            price=p,
            display=r["price"],
            tag=r.get("tag", ""),
            pay=r.get("pay", ""),
            lower=paid(r.get("pay", "")),
            shop=r.get("shop", ""),
            area=r.get("area", ""),
            source=r["source"],
            ad=bool(r.get("isAd")),
            pic=photo
            if re.fullmatch(r"https://[\w.-]+\.alicdn\.com/[^?#]+", photo)
            else "",
            url=f"https://{host}/item.htm?id={pid}",
            kind=notes.get("types", {}).get(str(r["n"]), "待核"),
            band="价格待核" if p is None else labs[bisect_right(cut, p)],
        )
    if not rows:
        raise ValueError("No market data")
    allrows = list(rows.values())
    prices = [r["price"] for r in allrows if r["price"] is not None]
    counts = Counter(r["band"] for r in allrows)
    return dict(
        query=src["query"],
        at=at(src["at"]),
        raw=len(src["rows"]),
        rows=allrows,
        titles=len({r["title"] for r in allrows if r["title"]}),
        shops=len({r["shop"] for r in allrows if r["shop"]}),
        median=round(median(prices), 4) if prices else None,
        paid=sum(r["lower"] is not None for r in allrows),
        bands={
            label: counts[label]
            for label in labs + (["价格待核"] if counts["价格待核"] else [])
        },
    )


EMPTY_REVIEWS = (
    "该用户未填写评价内容",
    "该用户未及时主动评价，系统默认好评",
    "该用户觉得商品非常好，给出好评",
    "此用户没有填写评价",
    "此用户没有填写评论!",
)


def code_reviews(raw, spec, code):
    skip = spec.get("exclude", {})
    tags = spec.get("codes", {})
    nums = {str(i + 1) for i in range(len(raw))}
    if (skip.keys() | tags.keys()) - nums or skip.keys() & tags.keys():
        raise ValueError(f"{code}: invalid review references")
    seen = set()
    rows = []
    for i, r in enumerate(raw, 1):
        key = str(i)
        fingerprint = tuple(
            re.sub(r"[\x00-\x1f]+", " ", r.get(k, "")).strip()
            for k in ("date", "sku", "body", "more")
        )
        reason = skip.get(key, "")
        if not reason and not (fingerprint[2] or fingerprint[3]):
            reason = "空白"
        if not reason and not fingerprint[3] and fingerprint[2] in EMPTY_REVIEWS:
            reason = "系统占位"
        if not reason and fingerprint in seen:
            reason = "同日同规格同文，疑似重复"
        seen.add(fingerprint)
        if reason and tags.get(key):
            raise ValueError(f"{code}{i:03d}: excluded but tagged")
        rows.append(
            dict(
                key=f"{code}{i:03d}",
                date=fingerprint[0],
                sku=fingerprint[1],
                body=fingerprint[2],
                more=fingerprint[3],
                exclude=reason,
                tags=list(dict.fromkeys(tags.get(key, []))),
            )
        )
    return rows


def stitch(folder, assets):
    paths = []
    bucket = []
    height = 0

    def flush():
        if not bucket:
            return
        canvas = Image.new("RGB", (750, sum(h for _, h in bucket)), "white")
        y = 0
        for file, h in bucket:
            with Image.open(folder / file) as im:
                canvas.paste(
                    im.convert("RGB").resize((750, h), Image.Resampling.LANCZOS), (0, y)
                )
            y += h
        name = f"详情长图-{len(paths) + 1:02d}.jpg"
        canvas.save(folder / name, quality=90)
        paths.append(name)

    for a in assets:
        if a["kind"] != "详情":
            continue
        h = max(1, round(750 * a["h"] / a["w"]))
        if h > 24000:
            raise ValueError("Split oversize detail before stitching")
        if height + h > 9500:
            flush()
            bucket = []
            height = 0
        bucket.append((a["file"], h))
        height += h
    flush()
    return paths


def product(raw, dest, spec, code, partial=False, supplement=None):
    pid = spec["id"]
    if not re.fullmatch("[0-9]{5,25}", pid):
        raise ValueError("invalid ID")
    extension = []
    source = "原始采集"
    if supplement:
        src, meta, reviews, extension, source = supplement
    else:
        src = raw / pid
        meta = read(src / "meta.json")
        reviews = (
            read(src / "reviews.json")
            if not partial or (src / "reviews.json").exists()
            else dict(id=pid, rows=[], status="未采集")
        )
    if item(meta["url"])["id"] != pid or meta["id"] != pid or reviews.get("id") != pid:
        raise ValueError("mismatched item")
    directory = f"{code}-{pid}"
    folder = dest / directory if dest is not None else None
    if folder:
        folder.mkdir()
    assets = []
    filtered = []
    manual = dict(spec.get("omitImages", {}))
    issues = []
    for typ, tag, label in [("main", "M", "主图"), ("detail", "D", "详情")]:
        if folder:
            (folder / label).mkdir()
        if not meta[typ]:
            issues.append(label + "缺失")
        for i, info in enumerate(meta[typ], 1):
            key = f"{code}-{tag}{i:02d}"
            if supplement and info.get("status") not in (None, "可用", "待看动图"):
                filtered.append([key, info["status"]])
                continue
            if not info.get("file") or (
                not supplement and info.get("file") != tag.lower() + str(i)
            ):
                issues.append(key + " 未取得")
                continue
            file = (raw / pid if info.get("assisted") and supplement else src) / info[
                "file"
            ]
            if file.is_symlink() or file.parent.is_symlink():
                raise ValueError("Expected local image")
            data = file.read_bytes()
            if (
                info.get("sha256")
                and info["sha256"] != hashlib.sha256(data).hexdigest()
            ):
                raise ValueError("Image hash mismatch " + key)
            if key in manual:
                why = manual.pop(key)
                if not isinstance(why, str) or not why.strip():
                    raise ValueError("Explain image exclusion")
                filtered.append([key, why])
                continue
            with Image.open(file) as im:
                im.load()
                if min(im.size) <= 1:
                    raise ValueError(key + " placeholder")
                ext = {
                    "JPEG": "jpg",
                    "PNG": "png",
                    "WEBP": "webp",
                    "GIF": "gif",
                    "AVIF": "avif",
                }[im.format]
                w, h = im.size
                if not supplement:
                    from shopprism import quality

                    state = quality(im, info["src"], hashlib.sha256(data).hexdigest())
                    if state not in ("可用", "待看动图"):
                        filtered.append([key, state])
                        continue
            path = f"{label}/{key}.{ext}"
            if folder:
                (folder / path).write_bytes(data)
            if info.get("fromThumb") or (w, h) != (info["w"], info["h"]):
                issues.append(key + " 缩略或尺寸变化")
            assets.append(
                dict(
                    key=key,
                    kind=label,
                    file=path,
                    w=w,
                    h=h,
                    sha256=hashlib.sha256(data).hexdigest(),
                    src=(info["src"] if supplement and not info.get("assisted")
                         else info["src"].split("?")[0]),
                    **(
                        {"source": "EGO 补图"}
                        if supplement and info.get("assisted")
                        else {}
                    ),
                )
            )
        if meta[typ] and not any(a["kind"] == label for a in assets):
            issues.append(label + "无可用素材")
    if manual:
        raise ValueError("Unknown or already filtered image reference")
    sample = spec.get("sample")
    if sample:
        n = sample["reviews"]
        if type(n) is not int or not 1 <= n <= len(reviews["rows"]):
            raise ValueError("Invalid offline review sample")
        reviews["rows"] = reviews["rows"][:n]
        reviews["status"] = "离线回放 / 原序前 " + str(n) + " 条"
    rows = code_reviews(reviews["rows"], spec, code)
    if not rows:
        issues.append("未取得评价")
    if rows and not spec.get("coded"):
        issues.append("评价尚未完成主题复核")
    if reviews["status"] in (
        "list changed",
        "missing",
        "bounded scroll",
        "in progress",
    ):
        issues.append("评价列表需复核")
    sku = (
        meta.get("checked", [])
        if supplement
        else (
            read(src / "skus.json")
            if not partial or (src / "skus.json").exists()
            else []
        )
    )
    if sample:
        chosen = sample["skuLabels"]
        if (
            not chosen
            or len(set(chosen)) != len(chosen)
            or any(
                sum(s["label"] == label and s["verified"] for s in sku) != 1
                for label in chosen
            )
        ):
            raise ValueError("Only use exact verified labels for a replay")
        sku = [
            next(s for s in sku if s["label"] == label and s["verified"])
            for label in chosen
        ]
    for i, s in enumerate(sku, 1):
        manual = supplement and s.get("manual") is True
        if not selected_label(s.get("label"), s.get("selected"), manual):
            s["verified"] = False
        s["amount"] = price(s["price"], manual=manual) if s["verified"] else None
        s["role"] = (
            "原页人工核价" if manual else
            "EGO 辅助核价" if supplement else spec.get("sku", {}).get(str(i), "待核")
        )
        if s["amount"] is None or s["role"] == "待核":
            issues.append(f"规格 {i} 待核")
    if supplement:
        if not extension:
            issues.append("未导出规格")
        elif any(r[11] == "待核" for r in extension):
            issues.append("部分扩展价格待核")
        if not sku:
            issues.append("未选中核价")
        if not any(r[13] is not None for r in extension) and not sku:
            issues.append("无可核优惠价")
        elif not sku and any(r[11] == "仅标价参考" for r in extension):
            issues.append("部分仅有标价")
    elif not sku:
        issues.append("规格未切换")
    if not meta.get("params"):
        issues.append("扩展未提供参数表" if supplement else "参数未取得")
    if set(spec.get("sku", {})) - {str(i + 1) for i in range(len(sku))}:
        raise ValueError("Invalid SKU reference")
    result = dict(
        code=code,
        source=source,
        assistAt=meta.get("assistAt") if supplement else None,
        extension=extension,
        filtered=filtered,
        id=pid,
        alias=spec["alias"] if folder else spec.get("alias", meta["title"]),
        role=spec["role"] if folder else spec.get("role", ""),
        dir=directory,
        title=meta["title"],
        url=meta["url"],
        at=at(meta["at"]),
        shop=meta["shop"],
        params=meta["params"],
        display=meta["price"],
        options=meta["sku"],
        sku=sku,
        count=meta["count"],
        review_at=at(reviews["at"]) if reviews.get("at") else None,
        order=reviews.get("order", ""),
        fold=reviews.get("fold", ""),
        status=reviews["status"],
        reviews=rows,
        usable=sum(not r["exclude"] for r in rows),
        follow=sum(bool(r["more"]) for r in rows),
        topics=dict(Counter(tag for r in rows for tag in r["tags"]).most_common()),
        assets=assets,
        strips=stitch(folder, assets) if folder else [],
        issues=issues,
        sections=spec.get("sections", []),
    )
    if not folder:
        return result
    write(folder / "评价记录.json", rows)
    write(
        folder / "商品及图片来源.json",
        {k: v for k, v in result.items() if k != "reviews"},
    )
    return result
