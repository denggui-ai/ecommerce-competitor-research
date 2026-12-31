"""Read or restore one known, private run. Never search a browser profile."""

import argparse
import hashlib
import json
import os
import tempfile
from pathlib import Path
from datetime import datetime, timezone
from PIL import Image
from archive import capture
from progress import status, read, publish


def inspect_run(src, hydrate=False):
    if src.is_symlink() or (src / ".round.lock").exists():
        raise ValueError("Use an idle private run, not a link")
    state = status(src)
    summary = {
        "version": "1.6",
        "space": state["space"],
        "checkpoint": state["event"],
        "items": [],
    }
    if (src / "cards.json").is_file():
        cards = read(src / "cards.json")
        summary["search"] = {
            "at": cards["at"],
            "query": cards["query"],
            "count": len(cards["rows"]),
        }
    for row in state["items"]:
        pid = row["id"]
        base = src / pid
        info = {
            "id": pid,
            "code": row["code"],
            "reuse": row["done"],
            "inspect": row["inspect"],
            "missing": row["missing"],
            "images": 0,
        }
        if (base / "meta.json").is_file():
            meta = read(base / "meta.json")
            info["metadataAt"] = meta["at"]
            for key, tag in [("main", "m"), ("detail", "d")]:
                for i, entry in enumerate(meta[key], 1):
                    if not entry.get("file"):
                        continue
                    if entry["file"] != tag + str(i):
                        raise ValueError("Image position changed")
                    file = base / entry["file"]
                    if file.is_symlink() or not file.is_file():
                        raise ValueError("Missing cached image")
                    with Image.open(file) as im:
                        im.load()
                        if min(im.size) < 2 or im.size != (entry["w"], entry["h"]):
                            raise ValueError("Invalid image dimensions")
                    digest = hashlib.sha256(file.read_bytes()).hexdigest()
                    if entry.get("sha256", digest) != digest:
                        raise ValueError("Invalid cached image digest")
                    if hydrate:
                        entry["sha256"] = digest
                    info["images"] += 1
            if hydrate:
                publish(base / "meta.json", meta)
        if "sku" in row["done"]:
            skus = read(base / "skus.json")
            info["prices"] = len(skus)
            info["priceDates"] = sorted(
                {s.get("at") or "historical_time_unknown" for s in skus}
            )
        if "reviews" in row["done"]:
            sample = read(base / "reviews.json")
            info.update(reviewAt=sample.get("at"), reviews=len(sample["rows"]))
        for stage in ("images", "sku", "reviews"):
            path = base / (stage + "-progress.json")
            if path.exists():
                doc = read(path)
                if doc.get("id") != pid:
                    raise ValueError("Unexpected checkpoint ID")
                if stage not in row["done"]:
                    info[stage + "PendingRows"] = len(doc["rows"])
        summary["items"].append(info)
    return summary


def restore(src, dest, refresh=(), extend=()):
    if (
        src.is_symlink()
        or dest.is_symlink()
        or dest.exists()
        or src.name != dest.name
        or src.resolve() in dest.resolve().parents
    ):
        raise ValueError(
            "Use a new private directory with the same run name, outside the original"
        )
    manifest = inspect_run(src)
    if refresh or extend:
        if manifest["checkpoint"].get("status") in (
            "awaiting_user",
            "running",
            "failed",
            "budget_pause",
        ):
            raise ValueError("Preserve interrupted run before changing sampling scope")
        valid = {x["id"]: x["reuse"] for x in manifest["items"]}
        if any("sku" not in valid.get(k, []) for k in refresh) or any(
            "reviews" not in valid.get(k, []) for k in extend
        ):
            raise ValueError("Only refresh completed stages for planned IDs")
    dest.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        root = Path(tmp) / src.name
        capture(src, root, {"market": "search" in manifest})
        if inspect_run(root, True) != manifest:
            raise ValueError("Cache changed during copy")
        for pid in set(refresh) | set(extend):
            base = root / pid
            if pid in refresh:
                for f in ["skus.json", "sku-progress.json", "selection.json"]:
                    if (base / f).is_file():
                        (base / f).rename(base / ("historical-" + f))
            if pid in extend:
                prev = read(base / "reviews.json")
                (base / "reviews.json").rename(base / "historical-reviews.json")
                publish(base / "reviews-progress.json", prev)
        summary = inspect_run(root)
        summary.update(
            restoredAt=datetime.now(timezone.utc).isoformat(),
            requestedPrices=list(refresh),
            requestedExtensions=list(extend),
        )
        publish(root / "cache.json", summary)
        if dest.exists() or dest.is_symlink():
            raise FileExistsError(dest)
        root.rename(dest)
        return summary


if __name__ == "__main__":
    os.umask(0o077)
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--restore", type=Path)
    cli.add_argument("--refresh-prices", nargs="+", default=[])
    cli.add_argument("--extend-reviews", nargs="+", default=[])
    a = cli.parse_args()
    if not a.restore and (a.refresh_prices or a.extend_reviews):
        cli.error("Changes require --restore to a new directory")
    info = (
        restore(a.source, a.restore, a.refresh_prices, a.extend_reviews)
        if a.restore
        else inspect_run(a.source)
    )
    print(json.dumps(info, ensure_ascii=False, indent=2))
