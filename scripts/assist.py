"""EGO field checks bound to one reviewed ShopPrism export. No network access."""

import json
import re
from hashlib import sha256
from progress import status
from intake import require, norm, regular, safe_text, asset
from data import price, at
from sources import LIMITS


def previous(root, pid, source):
    path = root / pid / "assist.json"
    if (root / pid).is_symlink() or path.is_symlink():
        raise ValueError("Linked assistance")
    if not path.exists():
        return {}
    doc = json.loads(regular(path))
    require(
        doc.get("id") == pid and doc.get("sourceHash") == source,
        "Changed export or assisted item",
    )
    return doc


def job(root, pid, ledger, bundle, *, recheck_loaded=False):
    from shopprism import prepare, SCHEMA
    from sources import route

    state = status(root)
    event = state["event"]
    require(
        not route(state)["checkpointProtected"]
        or (
            event.get("stage") == "assist"
            and event.get("status") == "budget_pause"
            and event.get("id") == pid
        ),
        "Read-only check of original page required",
    )
    if (
        event.get("status") == "checked"
        and event.get("source", "ego") == "ego"
        and event.get("id") not in (None, pid)
    ):
        raise ValueError("Complete the original checked item first")
    doc = json.loads(regular(ledger))
    require(
        doc.get("version") == "1.6"
        and [r["id"] for r in doc["items"]] == [r["id"] for r in state["items"]],
        "Field plan changed",
    )
    row = next(r for r in doc["items"] if r["id"] == pid)
    require(
        row["grade"] in ("B", "C") and row["sourceHash"] and row["fields"],
        "No eligible field check",
    )
    data = regular(bundle)
    digest = sha256(data).hexdigest()
    src = json.loads(data)
    require(
        digest == row["sourceHash"]
        and src.get("schema") == SCHEMA
        and src["meta"]["id"] == pid
        and all(norm(row[k]) == norm(src["meta"][k]) for k in ("shop", "title")),
        "Wrong product source",
    )
    require(
        not any(
            (root / pid / n).exists()
            for n in (
                "meta.json",
                "reviews.json",
                "skus.json",
                "sku-progress.json",
                "images-progress.json",
                "reviews-progress.json",
            )
        ),
        "Preserve existing browser evidence",
    )
    _, _, stocks, _ = prepare(src, bundle, root, row["source"])
    before = previous(root, pid, digest)
    seen = {
        norm(r["label"])
        for r in before.get("sku", [])
        if r.get("verified")
        and r.get("label") in r.get("selected", [])
        and price(r.get("price"))
    }
    valid = {(int(s[2]), s[3], s[4]) for s in stocks if s[12]}
    labels = []
    for s in row["verify"]:
        require((s["n"], s["sid"], s["label"]) in valid, "Ineligible SKU")
        if norm(s["label"]) not in seen:
            labels.append(s["label"])
    require(
        len(labels) == len(set(labels))
        and len(labels) + len(seen) <= LIMITS["variants"],
        "Representative cap exceeded",
    )
    gaps = {
        ("M" if x["label"] == "主图" else "D", x["n"]): x["url"] for x in src["missing"]
    }
    images = []
    for x in row["missing"]:
        require(
            gaps.get((x["kind"], x["n"])) == x["url"]
            and x["key"] == f"{row['code']}-{x['kind']}{x['n']:02d}",
            "Incorrect image gap",
        )
        was_checked = x["key"] in before.get("inspected", [])
        acquired = any(
            (i["kind"], i["n"]) == (x["kind"], x["n"]) for i in before.get("images", [])
        )
        if not acquired and was_checked == recheck_loaded:
            images.append(x)
    params = "参数" in row["fields"] and not before.get("params")
    reviews = (
        "首批评价" in row["fields"] and not src["reviews"] and not before.get("reviews")
    )
    if recheck_loaded:
        labels, params, reviews = [], False, False
    require(labels or params or reviews or images, "No outstanding automatic check")
    return dict(
        sourceHash=digest,
        title=row["title"],
        shop=row["shop"],
        labels=labels,
        params=params,
        images=images,
        reviews=reviews,
        prior=before.get("at"),
    )


def patch(root, meta, reviews, stocks, source, gaps):
    from shopprism import quality
    from PIL import Image

    pid = meta["id"]
    base = root / pid
    prior = previous(root, pid, source)
    if not prior:
        return
    require(
        all(norm(meta[k]) == norm(prior[k]) for k in ("shop", "title")),
        "Assisted identity mismatch",
    )
    meta["assistAt"] = at(prior["at"])
    if prior.get("params"):
        safe_text([prior["params"]])
        meta["params"] = prior["params"]
    allowed = {norm(r[4]): r[4] for r in stocks if r[12] is not None}
    checked = []
    for r in prior.get("sku", []):
        key = norm(r["label"])
        require(
            key in allowed
            and r["id"] == pid
            and r["verified"] is True
            and r["selected"] == [r["label"]]
            and at(r["at"]),
            "Unverified assisted price",
        )
        if (price(r["price"]) or 0) <= 0:
            continue
        checked.append(
            {
                k: r[k]
                for k in (
                    "id",
                    "label",
                    "selected",
                    "verified",
                    "price",
                    "at",
                    "position",
                )
            }
        )
    require(
        len(checked) == len({norm(r["label"]) for r in checked}) <= LIMITS["variants"],
        "Duplicate or excessive checked options",
    )
    meta["checked"] = checked
    aux = prior.get("reviews")
    if aux:
        require(
            aux["id"] == pid
            and not reviews["rows"]
            and 0 < len(aux["rows"]) <= LIMITS["reviewLimit"],
            "Never append overlapping review samples",
        )
        rows = [
            {k: str(r.get(k, "")) for k in ("date", "sku", "body", "more")}
            for r in aux["rows"]
        ]
        for r in rows:
            safe_text(r.values())
        reviews.update(
            id=pid, at=aux["at"], order="EGO 首批", status="辅助补入空缺评价", rows=rows
        )
    expected = {(v["label"], v["n"]): v["url"] for v in gaps}
    for v in prior.get("images", []):
        k = v["kind"]
        n = v["n"]
        require(
            k in ("M", "D")
            and type(n) is int
            and n > 0
            and v["file"] == f"assist-{k}{n}"
            and expected.get(("主图" if k == "M" else "详情图", n)) == v["src"]
            and re.fullmatch("[a-f0-9]{64}", v["sha256"]),
            "Unexpected image patch",
        )
        group = meta["main" if k == "M" else "detail"]
        require(not group[n - 1], "Cannot overwrite original image")
        asset(base, v["file"], v["sha256"])
        with Image.open(base / v["file"]) as im:
            im.load()
            flag = quality(im, v["src"], v["sha256"])
            group[n - 1] = dict(
                src=v["src"],
                file=v["file"],
                sha256=v["sha256"],
                w=im.width,
                h=im.height,
                assisted=True,
                status=flag,
            )
