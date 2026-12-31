"""Inspect the local install or prepare a JSON-parameterized EGO round on stdout."""

import argparse
import json
import os
import platform
import plistlib
import re
import shutil
import sys
from pathlib import Path
from urllib.parse import urlsplit, parse_qs


def probe(home, apps, which=shutil.which):
    cli = which("ego-browser")
    if not cli:
        for name in ("ego-browser", "ego-browser.exe"):
            file = home / ".local" / "bin" / name
            if file.is_file() and os.access(file, os.X_OK):
                cli = str(file)
                break
    version = None
    for base in apps:
        try:
            app = plistlib.loads(
                (base / "ego lite.app/Contents/Info.plist").read_bytes()
            )
            if app.get("CFBundleIdentifier") == "com.citrolabs.ego.lite":
                version = app.get("CFBundleShortVersionString") or app.get(
                    "CFBundleVersion"
                )
                break
        except (OSError, ValueError, plistlib.InvalidFileException):
            pass
    return dict(
        os=platform.system(),
        mac_bundle_version=version,
        cli=cli,
        status="cli_found" if cli else "bundle_only" if version else "not_detected",
        connection="untested",
        site="untested",
    )


def item(link):
    url = urlsplit(link)
    ids = parse_qs(url.query).get("id", [])
    if (
        url.scheme != "https"
        or url.netloc not in {"item.taobao.com", "detail.tmall.com"}
        or url.path != "/item.htm"
        or len(ids) != 1
        or not re.fullmatch(r"[0-9]{5,25}", ids[0])
    ):
        raise ValueError(
            "Provide a canonical Taobao/Tmall item URL with one numeric id"
        )
    return {"id": ids[0], "url": f"https://{url.netloc}/item.htm?id={ids[0]}"}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "op",
        choices=["probe", "start", "search", "product", "next", "finish", "preview"],
    )
    cli.add_argument("root", type=Path, nargs="?")
    cli.add_argument("value", nargs="?")
    modes = {"light": (20, 2), "standard": (40, 3), "deep": (100, 6)}
    cli.add_argument("--mode", choices=modes, default="standard")
    cli.add_argument("--limit", type=int, help="Explicit review cap")
    cli.add_argument("--variants", type=int, help="Explicit representative SKU cap")
    cli.add_argument(
        "--budget", type=int, default=16, help="Maximum page actions per round"
    )
    cli.add_argument(
        "--interval", type=int, default=3, help="Minimum seconds between page actions"
    )
    cli.add_argument(
        "--continue-round",
        action="store_true",
        help="Resume a saved action-budget pause after inspection",
    )
    cli.add_argument("--page")
    cli.add_argument(
        "--pick", help="Comma-separated 1-based option positions for targeted pricing"
    )
    cli.add_argument(
        "--images-first",
        action="store_true",
        help="Inspect original options before selecting variants",
    )
    cli.add_argument(
        "--resume-confirmed",
        action="store_true",
        help="Only after explicit user confirmation of manual completion",
    )
    cli.add_argument(
        "--retry-stage",
        choices=["images", "sku", "reviews"],
        help="After inspecting an incomplete saved stage",
    )
    cli.add_argument(
        "--check-only",
        action="store_true",
        help="Read the current page without navigation, clicks, or new data",
    )
    cli.add_argument(
        "--assist", type=Path, help="Inspect only gaps in a reviewed V1.6 ledger"
    )
    cli.add_argument(
        "--bundle", type=Path, help="Frozen ShopPrism.json matching the ledger"
    )
    cli.add_argument(
        "--recheck-loaded",
        action="store_true",
        help="Explicitly inspect only previously missing loaded slots on the current item",
    )
    a = cli.parse_args()
    if a.recheck_loaded and not a.assist:
        cli.error("Use --assist and --bundle")
    if bool(a.assist) != bool(a.bundle) or (
        a.assist
        and (
            a.op != "product"
            or a.check_only
            or a.resume_confirmed
            or a.pick
            or a.retry_stage
            or a.images_first
            or a.mode != "standard"
            or a.limit
            or a.variants
            or a.interval < 3
            or a.budget > 16
        )
    ):
        cli.error("Use --assist and --bundle only with a normal standard product round")
    a.limit = modes[a.mode][0] if a.limit is None else a.limit
    a.variants = modes[a.mode][1] if a.variants is None else a.variants
    if not 1 <= a.budget <= 100 or not 1 <= a.interval <= 60:
        cli.error("budget 1..100, interval 1..60 seconds")
    if a.check_only and (
        a.op not in ("next", "product") or a.retry_stage or a.pick or a.images_first
    ):
        cli.error(
            "Use --check-only alone on next/product, with confirmation where required"
        )
    if a.op == "probe":
        result = probe(
            Path.home(), [Path("/Applications"), Path.home() / "Applications"]
        )
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result["cli"] else 2
    if not a.root or not re.fullmatch("p[0-9]+", a.page or "p1"):
        cli.error("supply a new run directory and valid page label")
    root = a.root.resolve()
    if not (1 <= a.limit <= 500 and 1 <= a.variants <= 60):
        cli.error("expected --limit 1..500 and --variants 1..60")
    if a.op == "start":
        root.mkdir(mode=0o700, parents=True, exist_ok=False)
    if not root.is_dir():
        cli.error("start the run first")
    limits = dict(
        mode=a.mode,
        limit=a.limit,
        variants=a.variants,
        budget=a.budget,
        intervalMs=a.interval * 1000,
    )
    if a.op == "preview":
        from preview import preview

        preview(root, limits)
        return 0
    cfg = dict(
        op=a.op,
        root=str(root),
        name="电商调研 " + root.name,
        page=a.page or "p1",
        **limits,
    )
    if a.op == "search":
        if not (a.value or "").strip():
            cli.error("empty query")
        cfg["query"] = a.value.strip()
    if a.op == "product":
        try:
            cfg.update(item(a.value or ""))
        except ValueError as e:
            cli.error(str(e))
    from progress import read, status, stages, STAGES

    event = (
        read(root / "checkpoint.json") if (root / "checkpoint.json").exists() else {}
    )
    if (
        a.op == "product"
        and (a.resume_confirmed or a.check_only)
        and event.get("page")
        and event.get("id") == cfg.get("id")
    ):
        if a.page and a.page != event["page"]:
            cli.error("Use the original checkpoint page")
        cfg["page"] = event["page"]
    if event.get("source") == "shopprism" and event.get("status") != "checked":
        cli.error("Paused in ShopPrism. Restore the same page there first.")
    if a.assist and event.get("status") in ("running", "failed"):
        cli.error("Resolve prior interruption before assistance")
    if event and event.get("status") not in (
        "running",
        "checked",
        "saved",
        "failed",
        "awaiting_user",
        "budget_pause",
    ):
        cli.error(
            "Unknown checkpoint state. Inspect the saved checkpoint before continuing."
        )
    if event.get("status") == "failed" and event.get("reason") not in (
        "access_error",
        "inspect_current_page",
    ):
        cli.error(
            "Unknown interruption. Inspect the saved checkpoint before continuing."
        )
    if event.get("status") == "budget_pause":
        if not a.continue_round or a.op not in ("product", "next", "search"):
            cli.error("Round budget reached. Inspect progress before --continue-round.")
        if (event.get("id") == "search") != (a.op == "search"):
            cli.error("Resume the interrupted operation first")
    elif a.continue_round:
        cli.error("Not paused by a budget")
    cfg["expected"] = event
    if event.get("status") == "awaiting_user" or (
        event.get("status") == "failed" and event.get("reason") == "access_error"
    ):
        if not a.resume_confirmed or a.op not in ("next", "product", "search"):
            cli.error("Awaiting user confirmation. No browser action generated.")
        if (a.op == "search") != (event.get("id") == "search"):
            cli.error("Resume the interrupted operation first")
    elif a.resume_confirmed:
        cli.error("No awaiting-user checkpoint")
    if a.op == "search" and (root / "cards.json").exists():
        saved = read(root / "cards.json")
        if saved.get("query") != cfg["query"] or not saved.get("rows"):
            cli.error("Different or incomplete cached search. Inspect original input.")
        print(
            "console.log('Search already sampled. Use cards.json with its original date.');"
        )
        return 0
    if a.op == "next":
        batch = status(root)
        if not batch["next"]:
            if batch["complete"] != batch["count"]:
                cli.error("Inspect partial stages before retry")
            print("console.log('Plan already complete');")
            return 0
        row = next(x for x in batch["items"] if x["id"] == batch["next"])
        cfg.update(item(row["url"]), op="product", page=a.page or batch["page"])
    if cfg["op"] == "product":
        if (a.resume_confirmed or a.continue_round) and event["id"] != cfg["id"]:
            cli.error("Wrong item for handoff")
        if (root / "plan.json").exists() and cfg["id"] not in {
            v["id"] for v in read(root / "plan.json")["items"]
        }:
            cli.error("Not in original plan")
        done, inspect = stages(root, cfg["id"])
        if a.retry_stage and a.retry_stage not in inspect:
            cli.error("Cannot overwrite completed or absent stage")
        if inspect and a.retry_stage and a.retry_stage != inspect[0]:
            cli.error("Repair earliest unresolved stage first")
        if inspect and not a.retry_stage:
            cli.error("Review incomplete files before retry: " + str(inspect))
        if (
            len(done) == len(STAGES) or (a.images_first and "images" in done)
        ) and not a.check_only:
            print("console.log('Evidence already complete');")
            return 0
        cfg.update(done=done, retry=a.retry_stage, imagesFirst=a.images_first)
        if a.pick:
            if not re.fullmatch(r"[1-9][0-9]{0,3}(,[1-9][0-9]{0,3})*", a.pick):
                cli.error("Use comma-separated positive integers")
            cfg["pick"] = list(dict.fromkeys(int(n) for n in a.pick.split(",")))
            if len(cfg["pick"]) > a.variants:
                cli.error("Increase --variants to cover selected positions")
        partial = root / cfg["id"] / "sku-progress.json"
        if "sku" not in done and partial.exists() and a.retry_stage != "sku":
            saved = read(partial)
            if saved["id"] != cfg["id"]:
                cli.error("Mismatched variant checkpoint")
            cfg["previous"] = saved["rows"]
            if a.pick and saved.get("pick") and cfg["pick"] != saved["pick"]:
                cli.error("Keep checkpoint SKU order")
            if not a.pick and saved.get("pick"):
                cfg["pick"] = saved["pick"]
            if len(cfg.get("pick", [])) > a.variants:
                cli.error(
                    "Saved selection exceeds mode. Restore the previous --variants."
                )
        if (
            event.get("status") == "budget_pause"
            and event.get("settings")
            and any(
                event["settings"][k] != limits[k] for k in ("mode", "limit", "variants")
            )
        ):
            cli.error("Resume with original mode and sample caps")
    if not re.fullmatch("p[0-9]+", cfg["page"]):
        cli.error("Invalid page in checkpoint")
    cfg["resume"] = a.resume_confirmed
    cfg["checkOnly"] = a.check_only
    cfg["previousStage"] = (
        event.get("stage", "product") if event.get("id") == cfg.get("id") else "product"
    )
    if (
        a.resume_confirmed
        and event.get("reason", "").startswith("access_error")
        and cfg["op"] == "product"
        and not a.check_only
    ):
        cli.error("Run --resume-confirmed --check-only first after access error")
    if a.assist:
        from assist import job

        cfg["loadedOnly"] = a.recheck_loaded
        cfg["assist"] = job(
            root, cfg["id"], a.assist, a.bundle, recheck_loaded=a.recheck_loaded
        )
        if not a.page:
            cfg["page"] = status(root)["page"]
    print("const cfg = " + json.dumps(cfg) + ";")
    for script in ("policy.js", "taobao.mjs"):
        print(Path(__file__).with_name(script).read_text(encoding="utf-8"))


if __name__ == "__main__":
    sys.exit(main())
