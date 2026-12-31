"""Read a saved gallery. No network, browser, collector or state writes."""

import base64
import hashlib
import io
import json
import math
import re
import unicodedata
from collections import Counter
from pathlib import Path
from PIL import Image

REF = re.compile(r"@([A-Z](?:-[MD]\d{2,}|X?\d+)|#\d+)(?![0-9])")
KINDS = ["场景", "体验", "证明", "选购", "排除"]
SIGNALS = ["认可", "困扰", "期待", "观察"]


def check(test, reason):
    if not test:
        raise ValueError(reason)


def read(path):
    check(path.is_file() and not path.is_symlink(), f"缺少本地文件或是软链接 {path.name}")
    return json.loads(path.read_text(encoding="utf-8"))


def digest(b):
    return hashlib.sha256(b).hexdigest()


def price(v):
    check(v is None or (type(v) in (int, float) and math.isfinite(v) and v >= 0), "价格格式不正确")
    return v


def text(s):
    return "".join(c for c in unicodedata.normalize("NFKC", s).lower() if c.isalnum())


def local_media(root, ref, meta):
    leaf = Path(meta["file"])
    check(leaf.parts == (meta["kind"], leaf.name) and leaf.stem == ref, f"{ref} 文件引用非归档相对路径")
    path = root / leaf
    check(
        not path.is_symlink() and not path.parent.is_symlink() and path.resolve().is_relative_to(root),
        f"{ref} 文件越界",
    )
    b = path.read_bytes()
    check(digest(b) == meta["sha256"], f"{ref} 图片摘要不符")
    with Image.open(io.BytesIO(b)) as im:
        check(
            im.format in {"JPEG", "WEBP", "PNG", "GIF"} and im.size == (meta["w"], meta["h"]),
            f"{ref} 格式或尺寸不符",
        )
        im.load()
        mime = Image.MIME[im.format]
    return dict(
        key=ref,
        k=ref[0],
        kind=meta["kind"],
        w=meta["w"],
        h=meta["h"],
        sha=meta["sha256"],
        src="data:" + mime + ";base64," + base64.b64encode(b).decode("ascii"),
    )


def archive(folder, *, legacy=False):
    folder = folder.resolve(strict=True)
    f = folder / "搜索样本.json"
    source = read(f) if f.exists() else {}
    cards, items, skus, reviews, photos = [], {}, {}, [], {}
    ids, numbers = set(), set()
    for c in source.get("rows", []):
        check(
            type(c["n"]) is int
            and c["n"] > 0
            and c["id"]
            and c["id"] not in ids
            and c["n"] not in numbers,
            "搜索 ID 或位次重复，请先去重",
        )
        ids.add(c["id"])
        numbers.add(c["n"])
        v = {j: c.get(j) for j in ("id", "n", "title", "tag", "band", "pay", "shop", "lower")}
        v.update(price=price(c.get("price")), via="simba." in c.get("source", ""))
        cards.append(v)
    cards.sort(key=lambda x: x["n"])
    for root in sorted(folder.iterdir()):
        match = re.fullmatch(r"([A-Z])-(\d+)", root.name)
        if not match:
            continue
        k, pid = match.groups()
        check(root.is_dir() and not root.is_symlink(), "资料目录异常")
        meta = read(root / "商品及图片来源.json")
        check(
            meta["code"] == k
            and meta["id"] == pid
            and k not in items
            and pid not in {x["id"] for x in items.values()},
            f"{k} 商品编号冲突",
        )
        card = next((x for x in cards if x["id"] == pid), None)
        if card:
            card["k"] = k
        it = {
            n: meta.get(n)
            for n in (
                "id",
                "title",
                "shop",
                "alias",
                "display",
                "at",
                "review_at",
                "order",
                "status",
                "issues",
            )
        }
        it.update(k=k, card=card, source=meta.get("source") or "历史页面", selected=0)
        if not legacy:
            it.update(params=meta.get("params"), assistAt=meta.get("assistAt"))
        items[k] = it
        for n, s in enumerate(meta.get("sku", []), 1):
            key = k + str(n)
            if s.get("id") is not None:
                check(str(s["id"]) == pid, f"{key} 规格跨商品")
            verified = s.get("verified") is True
            if verified:
                from data import selected_label

                selected = s.get("selected")
                check(
                    isinstance(selected, list)
                    and s["label"]
                    and selected_label(s["label"], selected, s.get("manual") is True)
                    and (price(s.get("amount")) or 0) > 0,
                    f"{key} 选中规格或金额不符",
                )
            skus[key] = dict(
                key=key,
                k=k,
                label=s["label"],
                amount=price(s["amount"]) if verified else None,
                basis="选中价" if verified else "待核",
                note=("原页人工核价 · " + " / ".join(selected) + " · "
                      if verified and s.get("manual") is True else "") + s.get("price", ""),
                at=s.get("at") or (meta["at"] if legacy else "历史记录，时间未单列"),
            )
            it["selected"] += int(verified)
        ext_seen = set()
        for row in meta.get("extension", []):
            check(len(row) >= 14 and str(row[1]) == pid and str(row[2]).isdigit(), f"{k} 扩展行错位")
            check(
                re.fullmatch(r"[1-9][0-9]*", str(row[2])) and str(row[2]) not in ext_seen,
                f"{k} 扩展行号重复或格式无效",
            )
            ext_seen.add(str(row[2]))
            key = k + str(row[2])
            if key in skus:
                key = k + "X" + str(row[2])
            check(key not in skus, f"{key} 编号重复")
            excluded = row[10] != "商品选项" or row[7] in (0, "0") or row[11] == "排除"
            v = None if excluded else price(row[12])
            if v == 0:
                v = None
            skus[key] = dict(
                key=key,
                k=k,
                label=row[4],
                amount=v,
                at=row[9],
                basis="排除" if excluded else ("标价" if v is not None else "待核"),
                note=row[8],
            )
        seen = {}
        rr = read(root / "评价记录.json")
        it["raw"] = len(rr)
        for n, r in enumerate(rr, 1):
            check(r["key"] == f"{k}{n:03d}", f"{k} 评价顺序或编号异常")
            v = {j: r.get(j) or "" for j in ("key", "date", "body", "more", "sku", "exclude")}
            v.update(k=k, n=n, rawTags=r.get("tags") or [], duplicate="")
            check(
                isinstance(v["sku"], str) and all(isinstance(v[x], str) for x in ("body", "more")),
                f"{k} 规格或评价需要文字",
            )
            sig = (v["sku"], text(v["body"] + " " + v["more"]))
            if not v["exclude"] and sig[1] and sig[0]:
                v["duplicate"] = seen.get(sig, "")
                seen.setdefault(sig, v["key"])
            reviews.append(v)
        for i in meta.get("assets", []):
            key = i["key"]
            letter = {"主图": "M", "详情": "D"}[i["kind"]]
            check(re.fullmatch(k + "-" + letter + r"\d{2,}", key) and key not in photos, "图片编号冲突")
            photos[key] = local_media(root, key, i)
    check(items, "需要至少一个归档商品目录")
    check(not set(skus).intersection({r["key"] for r in reviews}), "规格号与评价号冲突")
    progress = folder / "补采清单.json"
    doc = read(progress) if progress.exists() else {}
    for entry in doc.get("items", []):
        k = entry.get("code")
        if k in items:
            check(str(entry["id"]) == items[k]["id"], f"{k} 进度与商品不符")
            items[k]["grade"] = entry.get("grade")
    manifest = digest(
        json.dumps(
            [cards, items, skus, reviews, {k: v["sha"] for k, v in photos.items()}],
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    )
    result = dict(
        version="1.7",
        patch="2.0.5",
        factDigest=manifest,
        progressDigest=digest(json.dumps(doc, ensure_ascii=False, sort_keys=True).encode()),
        query=source.get("query", ""),
        at=source.get("at", ""),
        cards=cards,
        items=items,
        skus=skus,
        reviews=reviews,
        photos=photos,
        bands=list(source.get("bands", {})),
        checkpoint={
            k: doc.get(k) for k in ("protected", "next", "ego", "missingSlots", "grades") if k in doc
        },
    )
    result["snapshot"] = bound_snapshot(result)
    return result


def bound_snapshot(d):
    context = [d[k] for k in ("factDigest", "progressDigest", "query", "at", "bands", "checkpoint")]
    return digest(json.dumps(context, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode())


def rows(values, width, field, minimum=1):
    check(isinstance(values, list) and len(values) >= minimum, f"{field} 项数不足")
    for v in values:
        check(
            isinstance(v, list) and len(v) == width and all(isinstance(s, str) and s.strip() for s in v),
            f"{field} 应有 {width} 个非空文本列",
        )


def seed(d):
    brands = {}
    for k, it in d["items"].items():
        group = [a for a in d["photos"] if a[0] == k]
        brands[k] = dict(
            id=it["id"],
            name=it["alias"],
            segment="",
            role="",
            primary="",
            features=[],
            focus="",
            proof="",
            counter="",
            action="",
            main={a: "" for a in group if "-M" in a},
            detail={a: "" for a in group if "-D" in a},
            path="",
            anchors=[],
        )
    tags = sorted({t for r in d["reviews"] if not r["exclude"] for t in r["rawTags"]})
    return dict(
        snapshot=d["snapshot"],
        category=d["query"],
        channel="",
        period="",
        hero="",
        hypothesis="",
        limit="",
        decisions=[],
        market="",
        comparison="",
        priceNote="",
        brands=brands,
        axes=[],
        pairs=[],
        themes={t: ["观察", [t], ""] for t in tags},
        edits={},
        voices=[],
        reviewNote="",
        needs=[],
        journey=[],
        mainNote="",
        detailNote="",
        shoot=[],
        story=[],
        opportunities=[],
        strategies=[],
        actions=[],
    )


def check_refs(o, refs):
    if isinstance(o, dict):
        for v in o.values():
            check_refs(v, refs)
    elif isinstance(o, list):
        for v in o:
            check_refs(v, refs)
    elif isinstance(o, str):
        for ref in REF.findall(o):
            check(ref in refs, f"找不到证据 @{ref}")


def prepare(d, plan):
    items, images, skus = d["items"], d["photos"], d["skus"]
    rr = {r["key"]: r for r in d["reviews"]}
    if "factDigest" in d:
        check(bound_snapshot(d) == d["snapshot"], "归档进度或查询已改变")
    check(plan.get("snapshot") == d["snapshot"], "归档与分析稿不是同一快照，请重新初始化并核对")
    check(set(plan["brands"]) == set(items), "分析清单与归档不符")
    check(plan["hero"] in images or (not images and not plan["hero"]), "封面图号无效")
    for f in (
        "category",
        "channel",
        "period",
        "hypothesis",
        "limit",
        "market",
        "comparison",
        "priceNote",
        "reviewNote",
        "mainNote",
        "detailNote",
    ):
        check(isinstance(plan[f], str) and plan[f].strip(), f"缺少 {f}")
    check(
        plan["axes"]
        and len(set(plan["axes"])) == len(plan["axes"])
        and all(isinstance(t, str) and t.strip() and "|" not in t for t in plan["axes"]),
        "需要品类比较维度",
    )
    for f, width in {
        "decisions": 2,
        "needs": 4,
        "journey": 4,
        "shoot": 3,
        "story": 3,
        "pairs": 5,
        "voices": 3,
        "opportunities": 6,
        "strategies": 5,
        "actions": 4,
    }.items():
        required = f == "decisions" or ("decision" in plan and f not in ("pairs", "voices"))
        rows(plan.setdefault(f, []), width, f, int(required))
    for k, brand in plan["brands"].items():
        check(
            brand["id"] == items[k]["id"] and len(brand["features"]) == len(plan["axes"]),
            f"{k} ID 或维度不符",
        )
        for value in [
            *brand["features"],
            *(
                brand[x]
                for x in ("name", "segment", "role", "focus", "proof", "counter", "action", "path")
            ),
        ]:
            check(isinstance(value, str) and value.strip(), f"{k} 缺分析")
        for field, letter in [("main", "M"), ("detail", "D")]:
            check(
                set(brand[field]) == {j for j in images if j.startswith(k + "-" + letter)},
                f"{k} 图位需要逐图复核",
            )
        check(
            set(brand["detail"].values()) <= set(KINDS)
            and all(s.strip() for s in brand["main"].values()),
            f"{k} 缺逐图判读",
        )
        check(
            all(x in brand["detail"] and brand["detail"][x] != "排除" for x in brand["anchors"]),
            f"{k} 关键图不符",
        )
        p = brand["primary"]
        if p:
            check(p in skus and skus[p]["k"] == k and skus[p]["amount"] is not None, f"{k} 代表规格不符")
        heights = Counter()
        for ref, t in brand["detail"].items():
            if t != "排除":
                heights[t] += images[ref]["h"] / images[ref]["w"]
        items[k]["height"] = (
            {x: round(100 * heights[x] / sum(heights.values()), 1) for x in KINDS[:-1]} if heights else {}
        )
    for _, a, b, kind, note in plan["pairs"]:
        check(
            a != b and all(q in skus and skus[q]["amount"] is not None for q in (a, b)),
            f"{a} {b} 存在非价格行",
        )
        check(skus[a]["basis"] == skus[b]["basis"], f"{a} {b} 不得混用价格口径")
        check(kind in ("同档", "配置", "结构"), f"{kind} 比价类型未知")
    themes = plan["themes"]
    check(
        isinstance(themes, dict)
        and (themes or not any(not r["exclude"] for r in rr.values()))
        and set(plan["edits"]) <= set(rr),
        "主题或修订行不存在",
    )
    for t, (pol, labels, rule) in themes.items():
        check(pol in SIGNALS and isinstance(labels, list) and rule.strip(), f"{t} 未写明主题定义")
    for r in rr.values():
        tags = [t for t, (_, src, _) in themes.items() if set(src).intersection(r["rawTags"])]
        if r["key"] in plan["edits"]:
            plus, minus, why = plan["edits"][r["key"]]
            check(
                why.strip()
                and not r["exclude"]
                and not set(plus).intersection(minus)
                and set(plus + minus) <= set(themes),
                f"{r['key']} 修订不合规",
            )
            tags = [t for t in themes if (t in tags or t in plus) and t not in minus]
            r["why"] = why
        r["tags"] = [] if r["exclude"] else tags
    for _, ref, quote in plan["voices"]:
        check(
            ref in rr
            and not rr[ref]["exclude"]
            and (quote in rr[ref]["body"] or quote in rr[ref]["more"]),
            f"{ref} 摘录须逐字取自纳入的正文或追评",
        )
    refs = set(images) | {k for k, r in rr.items() if not r["exclude"]} | set(skus) | {"#" + str(i["n"]) for i in d["cards"]}
    check_refs(plan, refs)
    d["cut"] = min(it["raw"] for it in items.values())
    d["plan"] = plan
    return d
