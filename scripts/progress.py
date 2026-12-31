"""Local, file-backed state. A completed stage must be backed by readable evidence."""

import hashlib
import argparse
import json
import os
import re
from pathlib import Path
from datetime import datetime, timezone

STAGES = ("images", "sku", "reviews")
FILES = {"images": "meta.json", "sku": "skus.json", "reviews": "reviews.json"}


def read(file):
    if file.is_symlink():
        raise ValueError("Unexpected symbolic link in collection")
    return json.loads(file.read_text(encoding="utf-8"))


def publish(file, data):
    tmp = file.with_name("." + file.name + "." + str(os.getpid()))
    with tmp.open("x", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    tmp.replace(file)


def plan(root, entries, page="p1", blocked=None):
    from ego import item

    if not root.is_dir() or not re.fullmatch("p[0-9]+", page):
        raise ValueError("Invalid run/page")
    rows = []
    for i, e in enumerate(entries):
        link = item(e if isinstance(e, str) else e["url"])
        if isinstance(e, dict) and str(e.get("id", link["id"])) != link["id"]:
            raise ValueError("ID mismatch")
        rows.append({**link, "code": chr(65 + i)})
    ids = {x["id"] for x in rows}
    if (
        not (0 < len(rows) <= 26)
        or len(ids) != len(rows)
        or (blocked and blocked not in ids)
    ):
        raise ValueError(
            "Supply 1..26 distinct canonical products and a valid paused ID"
        )
    file = root / "plan.json"
    cfg = dict(version="1.6", page=page, items=rows)
    if file.exists() and read(file).get("version") in (
        "1.1",
        "1.2",
        "1.3",
        "1.4",
        "1.5",
    ):
        cfg["version"] = read(file)["version"]
    if file.exists() and read(file) != cfg:
        raise ValueError(
            "Plan already set. Start a separate batch to change IDs/order."
        )
    if not file.exists():
        publish(file, cfg)
    if blocked:
        event = root / "checkpoint.json"
        if event.exists():
            raise ValueError("Existing checkpoint, inspect status first")
        publish(
            event,
            dict(
                id=blocked,
                status="awaiting_user",
                stage="images",
                page=page,
                reason="imported_verification",
                at=datetime.now(timezone.utc).isoformat(),
            ),
        )


def stages(root, pid):
    if not re.fullmatch(r"[0-9]{5,25}", pid):
        raise ValueError("Invalid product ID")
    base = root / pid
    if base.is_symlink():
        raise ValueError("Unexpected linked product directory")
    done = []
    problems = []
    labels = None

    def file_ok(img, tag, i):
        key = tag + str(i)
        path = base / key
        return (
            img.get("file") == key
            and not path.is_symlink()
            and path.is_file()
            and path.stat().st_size > 0
            and (
                not img.get("sha256")
                or hashlib.sha256(path.read_bytes()).hexdigest() == img["sha256"]
            )
            and min(img.get("w", 0), img.get("h", 0)) > 1
        )

    for key, filename in FILES.items():
        path = base / filename
        if not path.exists():
            if path.is_symlink():
                raise ValueError("Broken stage link")
            continue
        record = read(path)
        if key != "sku" and record.get("id") != pid:
            raise ValueError("Evidence ID mismatch: " + pid)
        if key == "images":
            from ego import item

            if item(record["url"])["id"] != pid:
                raise ValueError("URL mismatch: " + pid)
            labels = record.get("sku")
            good = all(
                record.get(k)
                and all(file_ok(a, tag, j) for j, a in enumerate(record[k], 1))
                for k, tag in (("main", "m"), ("detail", "d"))
            )
        elif key == "sku":
            if not isinstance(record, list) or any(
                x.get("id", pid) != pid
                or (labels and x.get("verified") and x.get("label") not in labels)
                for x in record
            ):
                raise ValueError("SKU evidence mismatch: " + pid)
            good = (
                isinstance(record, list)
                and bool(record)
                and all(
                    x.get("verified")
                    and x.get("price")
                    and x.get("label")
                    and x["label"] in x.get("selected", [])
                    for x in record
                )
            )
        else:
            good = bool(record.get("rows")) and record.get("status") not in (
                "missing",
                "list changed",
                "bounded scroll",
                "in progress",
                None,
                "",
            )
        (done if good else problems).append(key)
    return done, problems


def status(root):
    from ego import item

    cfg = read(root / "plan.json")
    event = (
        read(root / "checkpoint.json") if (root / "checkpoint.json").exists() else {}
    )
    if not 1 <= len(cfg["items"]) <= 26:
        raise ValueError("Invalid plan size")
    if event.get("status") == "awaiting_user" and event.get("id") not in {
        x["id"] for x in cfg["items"]
    }:
        raise ValueError("Unmatched handoff")
    states = []
    for i, row in enumerate(cfg["items"]):
        if item(row["url"])["id"] != row["id"] or row["code"] != chr(65 + i):
            raise ValueError("Plan mismatch")
        done, problems = stages(root, row["id"])
        missing = [s for s in STAGES if s not in done]
        state = (
            "complete"
            if not missing
            else "partial"
            if problems
            else "incomplete"
            if done
            else "pending"
        )
        if (
            event.get("id") == row["id"]
            and event.get("status")
            in ("awaiting_user", "failed", "running", "budget_pause")
            and (missing or event["status"] == "awaiting_user")
        ):
            state = event["status"]
        states.append(
            dict(**row, status=state, done=done, missing=missing, inspect=problems)
        )
    if len({x["id"] for x in states}) != len(states):
        raise ValueError("duplicate ID")
    pending = [r for r in states if r["status"] != "complete"]
    active = next(
        (
            r
            for r in pending
            if r["status"] in ("awaiting_user", "budget_pause")
            or (r["status"] == "failed" and event.get("reason") == "access_error")
        ),
        None,
    )
    nextrow = active or next((r for r in pending if not r["inspect"]), None)
    return dict(
        version="1.6",
        space="电商调研 " + root.name,
        page=event.get("page") or cfg["page"],
        count=len(states),
        complete=len(states) - len(pending),
        items=states,
        next=nextrow["id"] if nextrow else None,
        event=event,
    )


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["plan", "status"])
    parser.add_argument("root", type=Path)
    parser.add_argument("shortlist", nargs="?", type=Path)
    parser.add_argument("--page", default="p1")
    parser.add_argument(
        "--blocked-id", help="Import a V1.0 task paused for verification"
    )
    a = parser.parse_args()
    if a.action == "plan":
        if not a.shortlist:
            parser.error("Supply a JSON list of item URLs or objects with url")
        plan(a.root, read(a.shortlist), a.page, a.blocked_id)
    print(json.dumps(status(a.root), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
