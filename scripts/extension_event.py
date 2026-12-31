"""Record a manual ShopPrism handoff in a private working run. Never operate a browser."""

import argparse
import os
import json
from pathlib import Path
from datetime import datetime, timezone
from progress import status, publish
from sources import route

ITEM_ONLY = ("item_unavailable", "export_failed", "user_order")


def record(root, pid, reason, confirmed=False, checked=False):
    if root.is_symlink() or not root.is_dir():
        raise ValueError("Use an existing private working copy")
    lock = root / ".round.lock"
    lock.mkdir(mode=0o700)
    try:
        state = status(root)
        row = next((p for p in state["items"] if p["id"] == pid), None)
        prior = state["event"]
        if not row:
            raise ValueError("Item outside original plan")
        if reason == "restored":
            if not (
                confirmed
                and checked
                and prior.get("status") == "awaiting_user"
                and prior.get("source") == "shopprism"
                and prior.get("id") == pid
            ):
                raise ValueError(
                    "Need original ShopPrism handoff, user confirmation and same page inspection"
                )
            state_name = "checked"
        elif reason in ITEM_ONLY:
            if route(state)["checkpointProtected"] or not checked:
                raise ValueError("A readable page without an active handoff is required")
            if reason == "user_order" and not confirmed:
                raise ValueError("Need explicit user order")
            state_name = "deferred"
        elif reason in ("access_error_notice", "login", "verification", "user_control"):
            if route(state)["checkpointProtected"]:
                raise ValueError("Do not replace a prior handoff")
            state_name = "awaiting_user"
        else:
            raise ValueError("Unsupported event")
        rec = dict(
            id=pid,
            source="shopprism",
            stage="detail",
            status=state_name,
            reason="" if reason == "restored" else reason,
            at=datetime.now(timezone.utc).isoformat(),
            page=state["page"],
        )
        log = root / "events.jsonl"
        if log.is_symlink():
            raise ValueError("Linked log")
        if state_name != "deferred":
            publish(root / "checkpoint.json", rec)
        with log.open("a", encoding="utf-8") as f:
            f.write(json.dumps(rec) + "\n")
        return rec
    finally:
        lock.rmdir()


if __name__ == "__main__":
    os.umask(0o077)
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("root", type=Path)
    cli.add_argument("id")
    cli.add_argument(
        "reason",
        choices=[
            "access_error_notice",
            "verification",
            "login",
            "user_control",
            "restored",
            *ITEM_ONLY,
        ],
    )
    cli.add_argument("--user-confirmed", action="store_true")
    cli.add_argument("--same-page-readable", action="store_true")
    a = cli.parse_args()
    print(
        json.dumps(
            record(a.root, a.id, a.reason, a.user_confirmed, a.same_page_readable)
        )
    )
