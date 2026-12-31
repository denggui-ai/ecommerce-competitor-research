"""Plan one permitted data source. Inventory is local. Only --check-native can run a CLI."""

import argparse
from hashlib import sha256
import json
import os
import shutil
import subprocess
from pathlib import Path

from progress import status


DEFAULTS = dict(detail="shopprism", search="ego", verify="ego", status="local")
LIMITS = dict(
    perRound=1,
    intervalSeconds=3,
    actions=16,
    reviewLimit=40,
    variants=3,
    reviewPages=1,
    retry=0,
    reuse=True,
)


def route(state=None, source=None, offline=False, task="detail", platform="taobao"):
    """Select a tool, without giving permission to click, export or resume."""
    default = DEFAULTS[task]
    if default == "shopprism" and platform not in ("taobao", "tmall"):
        default = "ego"
    source = source or default
    event = (state or {}).get("event") or {}
    reason = event.get("reason", "")
    locked = event.get("status") not in (None, "checked", "saved") or reason.startswith(
        "access_error"
    )
    local = offline or task == "status" or source in ("local", "manifest")
    if locked:
        action = "preserve_checkpoint"
    elif local:
        action = "local_analysis"
    elif state and state.get("items") and not state.get("next") and task == "detail":
        action = "inspect_evidence"
    elif source == "shopprism" and default != "shopprism":
        action = "unsupported_route"
    elif source == "shopprism":
        action = "inspect_extension_before_export"
    elif source == "native":
        action = "check_native_first"
    else:
        action = "ego_preflight"
    held = locked or local or action in ("inspect_evidence", "unsupported_route")
    return dict(
        default=default,
        task=task,
        requested=source,
        effective="local" if held else source,
        action=action,
        checkpointProtected=locked,
        automaticFallback=False,
        offline=held,
        next=(state or {}).get("next"),
        complete=(state or {}).get("complete"),
        reason=reason,
        mode="standard",
        limits=LIMITS.copy(),
        nextStage=event.get("stage"),
        handoffSource=event.get("source", "ego") if locked else None,
        browserStarted=False,
        login="unverified",
        site="unverified",
    )


def installation():
    """Only compare the authorized local copy to the reviewed release manifest."""
    result = inspect_extension()
    if result["state"] != "manifest_only":
        return result
    base = Path.home() / "Library/Application Support/ShopPrism-Codex"
    install = base / "ShopPrism-1.30.0"
    ref = (
        Path(__file__).resolve().parents[3]
        / "03-验证与维护"
        / "2026-12-28_ShopPrism手动采集"
        / "限权副本清单.json"
    )
    if not ref.is_file():
        ref = (
            Path.home()
            / "电商工作流/电商竞品调研-competitor-research/03-验证与维护/2026-12-28_ShopPrism手动采集/限权副本清单.json"
        )
    try:
        if (
            ref.is_symlink()
            or not ref.is_file()
            or ref.stat().st_size > 65536
            or install.is_symlink()
        ):
            return dict(result, state="needs_integrity_review")
        content = ref.read_bytes()
        if (
            sha256(content).hexdigest()
            != "a303738207d2576ead1128bac580c9897a1cad2101094dc0c790292798abc6e0"
        ):
            return dict(result, state="inspect_reference")
        expected = json.loads(content)
        paths = list(install.rglob("*"))
        if any(p.is_symlink() for p in paths) or {
            str(p.relative_to(install)) for p in paths if p.is_file()
        } != set(expected):
            return dict(result, state="inspect_files")
        for rel, digest in expected.items():
            file = install / rel
            if (
                file.stat().st_size > 32 * 1024**2
                or sha256(file.read_bytes()).hexdigest() != digest
            ):
                return dict(result, state="inspect_files")
        exe = (
            Path.home()
            / "Library/Caches/ms-playwright/chromium-1234/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
        )
        present = exe.is_file() and os.access(exe, os.X_OK)
        return dict(
            result,
            state="files_verified" if present else "check_dedicated_browser",
            verifiedFiles=len(expected),
            dedicatedBrowserFound=present,
        )
    except (OSError, ValueError):
        return dict(result, state="needs_integrity_review")


def preflight(report):
    if report["offline"]:
        return report
    if report["effective"] == "shopprism":
        ext = installation()
        report["shopprism"] = ext
        if ext["state"] != "files_verified":
            report.update(effective="local", action="review_extension", offline=True)
            report["fallbackCandidate"] = (
                "ego"
                if ext["state"] in ("not_detected", "check_dedicated_browser")
                else None
            )
    elif report["effective"] == "ego":
        from ego import probe

        report["ego"] = probe(
            Path.home(), [Path("/Applications"), Path.home() / "Applications"]
        )
        if not report["ego"]["cli"]:
            report.update(effective="local", action="review_ego", offline=True)
    return report


def native_check():
    exe = shutil.which("taobao-native")
    result = {"state": "not_installed", "available": False, "productTested": False}
    if not exe:
        return result

    def run(args):
        p = subprocess.run([exe, *args], capture_output=True, text=True, timeout=12)
        body = json.loads(p.stdout or p.stderr)
        if not isinstance(body, dict):
            raise ValueError()
        value = body.get("result", body)
        if not isinstance(value, dict):
            raise ValueError()
        err = body.get("error") or value.get("error")
        if p.returncode or err or value.get("success") is False:
            msg = str(err or value.get("message", ""))
            if "功能暂时关闭" in msg:
                result["state"] = "disabled"
            elif "应用未运行" in msg:
                result["state"] = "not_running"
            elif any(w in msg for w in ("验证码", "登录", "验证", "访问异常")):
                result["state"] = "user_action"
            raise ValueError()
        return value

    result["state"] = "unavailable"
    try:
        tools = {
            t["name"]
            for t in run(["--help"]).get("tools", [])
            if isinstance(t, dict) and isinstance(t.get("name"), str)
        }
        result["advertised"] = sorted(
            tools
            & {
                "list_available_pages",
                "read_page_content",
                "get_product_skus",
                "search_products",
                "request_sku_selection",
                "navigate_to_url",
            }
        )
        if "list_available_pages" not in tools:
            return dict(result, state="unsupported")
        reply = run(
            ["list_available_pages", "--args", json.dumps({"sourceApp": "Codex"})]
        )
        if isinstance(reply.get("pages"), (list, dict)) and reply["pages"]:
            result.update(state="catalog_only", available=True)
    except (TypeError, ValueError, OSError, subprocess.SubprocessError):
        pass
    return result


def inspect_extension():
    """Check the restricted local copy only. Do not touch any browser profile."""
    folder = Path.home() / "Library/Application Support/ShopPrism-Codex"
    matches = sorted(folder.glob("ShopPrism-*/manifest.json"))
    result = dict(state="not_detected", productTested=False, browserStarted=False)
    if len(matches) != 1:
        return dict(result, state="check_version" if matches else "not_detected")
    p = matches[0]
    try:
        if (
            folder.is_symlink()
            or p.parent.is_symlink()
            or p.is_symlink()
            or p.stat().st_size > 65536
        ):
            return dict(result, state="inspect_permissions")
        m = json.loads(p.read_text())
        if (
            m.get("name") == "ShopPrism · 淘宝天猫限权版"
            and m["version"] == "1.30.0"
            and set(m["permissions"]) == {"storage", "downloads"}
            and set(m["host_permissions"])
            == {
                "https://item.taobao.com/*",
                "https://detail.tmall.com/*",
                "https://img.alicdn.com/*",
                "https://gw.alicdn.com/*",
            }
            and not m.get("optional_permissions")
            and not m.get("optional_host_permissions")
            and len(m["content_scripts"]) == 1
            and not m["content_scripts"][0].get("all_frames")
            and set(m["content_scripts"][0]["matches"])
            == {
                "https://item.taobao.com/item.htm*",
                "https://detail.tmall.com/item.htm*",
            }
        ):
            return dict(result, state="manifest_only", version=m["version"])
    except (OSError, AttributeError, ValueError, KeyError, TypeError):
        pass
    return dict(result, state="inspect_permissions")


def next_check(items, root):
    """Read original assistance alongside the ledger. Never schedule a repeat image check."""
    from assist import previous
    from data import price

    first = None
    for row in items:
        if not row.get("sourceHash") or row["grade"] == "D":
            continue
        pricing = row["pricing"]
        manual = pricing.get("manual", [])
        digest = pricing["selectionSourceHash"] if manual else row["sourceHash"]
        prior = previous(root, row["id"], digest) if root else {}
        fields = row["fields"]
        seen = {s["label"] for s in prior.get("sku", []) if s.get("verified")
                and s["label"] in s.get("selected", []) and (price(s.get("price")) or 0) > 0}
        if root and (
            len(seen | set(manual)) != pricing["selected"]
            or len(seen) + len(manual) != pricing["selected"]
            or any(s["label"] in seen or s["label"] in manual for s in row["verify"])
            or ("参数" in fields and prior.get("params"))
            or ("首批评价" in fields and prior.get("reviews"))
            or any((x["kind"], x["n"]) == (i["kind"], i["n"])
                   for x in row["missing"] for i in prior.get("images", []))
        ):
            raise ValueError("补采清单与本轮记录不符，请用同批输入离线重建清单")
        pending = any(x["key"] not in prior.get("inspected", []) for x in row["missing"])
        if not pending and "缺图原位核对" in fields and row["missing"]:
            fields[fields.index("缺图原位核对")] = "缺图已查未取得，不自动重试"
        if not first and (row["verify"] or "参数" in fields or "首批评价" in fields or pending):
            first = row["id"]
    return first


def pending_detail(report, state, root, items=()):
    """Order only missing ShopPrism details. Never advance the original handoff."""
    if (report["checkpointProtected"] or report["task"] != "detail"
            or report["requested"] != "shopprism" or report["default"] != "shopprism"):
        return
    covered = {r["id"] for r in items if r["available"]}
    missing = [r["id"] for r in state["items"]
               if r["status"] == "pending" and r["id"] not in covered]
    later = set()
    if missing and root:
        log = root / "events.jsonl"
        if log.is_symlink():
            raise ValueError("Linked log")
        if log.is_file():
            with log.open(encoding="utf-8") as f:
                for line in f:
                    event = json.loads(line)
                    if event.get("source") == "shopprism" and event.get("status") == "deferred":
                        later.add(event["id"])
    report["deferred"] = [pid for pid in missing if pid in later]
    report["next"] = next((pid for pid in missing if pid not in later), None)
    if missing and not report["next"]:
        report.update(next=missing[0], action="review_deferred")


def apply_ledger(report, state, path, root=None):
    from progress import read

    if (
        not state
        or not state.get("items")
        or path.is_symlink()
        or path.stat().st_size > 8 * 1024**2
    ):
        raise ValueError("Use a matching plan and a local field ledger")
    doc = read(path)
    items = doc["items"]
    if doc.get("version") != "1.6" or [(r["id"], r["code"]) for r in items] != [
        (r["id"], r["code"]) for r in state["items"]
    ]:
        raise ValueError("Wrong field ledger")
    full = all(v.get("available") for v in items)
    report["coverage"] = {
        key: doc[key]
        for key in (
            "market",
            "planned",
            "covered",
            "verified",
            "reported",
            "grades",
            "targets",
            "missingSlots",
        )
    }
    report["nextCheck"] = next_check(items, root)
    report["ego"] = {"complete": report["complete"], "next": report["next"]}
    if not report["checkpointProtected"]:
        report["next"] = report["nextCheck"]
    pending_detail(report, state, root, items)
    if report["checkpointProtected"] or report["offline"]:
        return report
    if report["task"] == "detail" and full and report["effective"] == "shopprism":
        report.update(action="reuse_detail_exports", effective="local", offline=True)
    elif report["task"] == "verify" and not report["nextCheck"]:
        report.update(action="inspect_evidence", effective="local", offline=True)
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--run", type=Path)
    cli.add_argument(
        "--ledger",
        type=Path,
        help="Read field coverage for this plan, never release an existing handoff",
    )
    cli.add_argument(
        "--source",
        choices=["ego", "native", "shopprism", "manifest", "local"],
        default=None,
    )
    cli.add_argument("--task", choices=DEFAULTS, default="detail")
    cli.add_argument(
        "--platform", choices=["taobao", "tmall", "other"], default="taobao"
    )
    cli.add_argument("--offline", action="store_true")
    cli.add_argument("--check-native", action="store_true")
    a = cli.parse_args()
    if a.run and (a.run.is_symlink() or (a.run / ".round.lock").exists()):
        cli.error("Check the idle original run first")
    state = None
    if a.run:
        if (a.run / "plan.json").exists():
            state = status(a.run)
        elif (a.run / "checkpoint.json").is_file():
            from progress import read

            state = {"event": read(a.run / "checkpoint.json")}
        elif not a.run.is_dir() or a.task not in ("search", "status"):
            cli.error("Use original run and plan")
    report = route(state, a.source, a.offline, a.task, a.platform)
    if a.ledger:
        apply_ledger(report, state, a.ledger, a.run)
    elif state and state.get("items"):
        pending_detail(report, state, a.run)
    if (
        a.task == "search"
        and a.run
        and (a.run / "cards.json").is_file()
        and not report["offline"]
    ):
        report.update(action="reuse_search", effective="local", offline=True)
    report = preflight(report)
    if a.check_native:
        if report["action"] != "check_native_first":
            cli.error(
                "Only explicit native preflight on an unblocked online task is allowed"
            )
        report["native"] = native_check()
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return int(a.check_native and not report["native"]["available"])


if __name__ == "__main__":
    os.umask(0o077)
    raise SystemExit(main())
