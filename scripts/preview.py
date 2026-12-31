"""Offline only. Preview the exact option chooser without producing browser actions."""

import json
import subprocess
from pathlib import Path
from progress import read, status
from sources import route


def preview(root, limits):
    state = status(root)
    cards = root / "cards.json"
    summary = {
        "version": "1.6",
        "sourcePlan": {**route(state, offline=True), "mode": limits["mode"]},
        "offline": True,
        "settings": limits,
        "space": state["space"],
        "next": state["next"],
        "checkpoint": state["event"],
        "complete": state["complete"],
        "items": [],
    }
    if cards.exists():
        old = read(cards)
        summary["search"] = {
            "at": old["at"],
            "query": old["query"],
            "unique": len({x["id"] for x in old["rows"]}),
        }
    inputs = []
    for row in state["items"]:
        src = root / row["id"]
        item = {**row, "sampleTarget": limits["limit"]}
        options = []
        if "images" in row["done"]:
            meta = read(src / "meta.json")
            options = meta.get("sku", [])
            item.update(
                imagesAt=meta["at"],
                main=len(meta["main"]),
                detail=len(meta["detail"]),
                options=len(options),
            )
        if "sku" in row["done"]:
            skus = read(src / "skus.json")
            item["verifiedPrices"] = len(skus)
            item["priceDates"] = sorted(
                {s.get("at") or "historical_time_unknown" for s in skus}
            )
        if "reviews" in row["done"]:
            sample = read(src / "reviews.json")
            item.update(
                rows=len(sample["rows"]),
                reviewAt=sample.get("at"),
                sampleInPreview=min(len(sample["rows"]), limits["limit"]),
            )
        for part in ["sku", "reviews", "images"]:
            f = src / (part + "-progress.json")
            if part not in row["done"] and f.is_file():
                doc = read(f)
                if doc["id"] != row["id"]:
                    raise ValueError("Progress ID mismatch")
                item[part + "Saved"] = len(doc.get("rows", []))
        summary["items"].append(item)
        inputs.append([[label, ""] for label in options])
    body = Path(__file__).with_name("policy.js").read_text(encoding="utf-8")
    body += """
const {readFileSync}=require('node:fs');
const {inputs,max}=JSON.parse(readFileSync(0,'utf8'));
console.log(JSON.stringify(inputs.map(values=>values.length?selectOptions(values,max):null)));
"""
    result = subprocess.run(
        ["node", "-e", body],
        input=json.dumps(dict(inputs=inputs, max=limits["variants"])),
        capture_output=True,
        check=True,
        text=True,
    )
    for item, estimate in zip(summary["items"], json.loads(result.stdout)):
        item["estimate"] = estimate
        item["actionsForSavedStages"] = 0
    print(json.dumps(summary, ensure_ascii=False, indent=2))
