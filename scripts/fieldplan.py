"""Produce an offline field ledger. Never edit a browser's progress or start a browser."""

from collections import Counter
from sources import LIMITS, route, next_check
from progress import status
from data import price, selected_label
from intake import norm, require

VERSION = "1.6"


def representatives(rows, wanted=None):
    pool = {int(r[2]): r for r in rows if r[12] is not None}
    if wanted is not None:
        require(
            isinstance(wanted, list)
            and 0 < len(wanted) <= LIMITS["variants"]
            and all(type(n) is int and n in pool for n in wanted)
            and len(set(wanted)) == len(wanted),
            "Select 1..3 distinct eligible source rows",
        )
        return [pool[n] for n in wanted]
    # A short list of candidate prices. Never treat the range as selected prices.
    choice = {}
    for r in pool.values():
        choice.setdefault(r[12], r)
    keys = sorted(choice)
    if not keys:
        return []
    return [choice[v] for v in dict.fromkeys([keys[0], keys[len(keys) // 2], keys[-1]])]


def pricing(p, card, market_at):
    tags = []
    selected = [
        s
        for s in p["sku"]
        if s["verified"]
        and s["amount"] is not None
        and s["amount"] > 0
        and selected_label(s["label"], s["selected"], s.get("manual") is True)
    ]
    search = (card or {}).get("price")
    display = p["display"]
    listing = (
        price(display.removeprefix("扩展概览 "))
        if display.startswith("扩展概览 ")
        else None
    )
    if listing and search and abs(search - listing) > 0.001:
        tags.append("搜索与概览金额不同，核对时间、规格及优惠条件")
    if p["extension"] and not selected:
        tags.append("未选中核价")
    if p["extension"] and not selected and not any(r[13] for r in p["extension"]):
        tags.append("优惠价缺失")
    return dict(
        search=search,
        tag=(card or {}).get("tag") or "",
        searchAt=market_at,
        display=display,
        at=p["at"],
        listing=listing,
        selected=len(selected),
        settlement=None,
        notes=tags,
    ), selected


def assess(p, spec, card, market_at, src):
    counts = Counter(a["kind"] for a in p["assets"])
    pricing_data, selected = pricing(p, card, market_at)
    manual = [s for s in selected if src and s.get("manual") is True]
    if manual:
        pricing_data["manual"] = [s["label"] for s in manual]
        pricing_data["selectionSourceHash"] = manual[0]["sourceHash"]
    selected_names = {norm(s["label"]) for s in selected}
    potential = representatives(p["extension"], spec.get("verifyRows")) if src else []
    wanted = [
        dict(n=int(r[2]), sid=r[3], label=r[4], regular=r[12], offer=r[13])
        for r in potential
        if norm(r[4]) not in selected_names
    ]
    gaps = []
    for s in (src or {}).get("slots", []):
        if s["status"] != "未下载":
            continue
        kind = "M" if s["label"] == "主图" else "D"
        key = f"{p['code']}-{kind}{s['n']:02d}"
        if any(issue == key + " 未取得" for issue in p["issues"]):
            gaps.append(dict(key=key, kind=kind, n=s["n"], url=s["url"]))
    fields = []
    if not counts["主图"]:
        fields.append("主图")
    if not counts["详情"]:
        fields.append("详情图")
    if not (potential or selected):
        fields.append("有效规格")
    if not p["usable"]:
        fields.append("有效评价")
    tasks = []
    if wanted:
        tasks.append("代表规格核价")
    if not p["params"]:
        tasks.append("参数")
    if gaps:
        tasks.append("缺图原位核对")
    if not p["reviews"]:
        tasks.append("首批评价")
    for f in fields:
        if f == "有效评价" and not p["reviews"]:
            continue
        if f in ("主图", "详情图") and any(
            x["kind"] == ("M" if f == "主图" else "D") for x in gaps
        ):
            continue
        tasks.append(f + "待检查")
    if not src and any("未取得" in s for s in p["issues"]):
        tasks.append("检查原图号")
    if not src and "规格未切换" in p["issues"]:
        tasks.append("检查选项")
    if not all(p.get(k) for k in ("id", "shop", "title")) or not (
        p["assets"] or p["usable"] or potential or selected
    ):
        grade = "D"
        tasks = ["人工核对商品身份及来源"]
    elif fields:
        grade = "C"
    elif tasks or not selected or p["issues"] or pricing_data["notes"]:
        grade = "B"
    else:
        grade = "A"
    return dict(
        code=p["code"],
        id=p["id"],
        alias=p["alias"],
        title=p["title"],
        shop=p["shop"],
        source=p["source"],
        sourceHash=(src or {}).get("fileSHA256"),
        grade=grade,
        main=counts["主图"],
        detail=counts["详情"],
        reviews=len(p["reviews"]),
        usable=p["usable"],
        references=sum(r[12] is not None for r in p["extension"]),
        pricing=pricing_data,
        missing=gaps,
        verify=wanted,
        fields=tasks,
        issues=p["issues"],
        available=grade != "D",
        dataAt=p["at"],
        primaryVerified=bool(selected) and not wanted,
        action=(
            "人工复核"
            if grade == "D"
            else "按缺口核对"
            if tasks
            else "复核记录"
            if grade != "A"
            else "复用"
        ),
    )


def ledger(raw, notes, market, products, evidence):
    state = status(raw) if (raw / "plan.json").is_file() else None
    planned = (state or {}).get("items") or notes.get("candidates") or products
    cards = {r["id"]: r for r in (market or {}).get("rows", [])}
    specs = {p["id"]: p for p in notes.get("products", [])}
    by_id = {p["id"]: p for p in products}
    sources = {s["source"]: s for s in (evidence or {}).get("shopprism", [])}
    plan = route(state, offline=True)
    items = []
    for i, entry in enumerate(planned):
        pid = entry["id"]
        if pid in by_id:
            p = by_id[pid]
            record = assess(
                p,
                specs[pid],
                cards.get(pid),
                (market or {}).get("at"),
                sources.get(p["source"]),
            )
        else:
            record = dict(
                code=chr(i + 65),
                id=pid,
                alias=entry.get("alias", pid),
                grade="D",
                available=False,
                source="待补资料",
                fields=["核对主来源或按计划采集详情"],
                action="核查来源",
                verify=[],
                missing=[],
                pricing={},
                issues=[],
            )
        record["online"] = (
            "暂停" if plan["checkpointProtected"] else "仅生成计划，未访问"
        )
        items.append(record)
    total = len(items)
    first = next_check(items, raw)
    for row in items:
        if row["fields"] == ["缺图已查未取得，不自动重试"]:
            row["action"] = "保留缺号"
    return dict(
        version=VERSION,
        mode="standard",
        replay=bool(notes.get("replay")),
        partial=bool(notes.get("_partial")),
        defaultDetail="shopprism",
        search="ego",
        assistance="ego",
        limits=LIMITS.copy(),
        market=len(cards),
        planned=total,
        covered=sum(x["available"] for x in items),
        verified=sum(bool(x.get("primaryVerified")) for x in items),
        reported=len(products),
        grades=dict(Counter(x["grade"] for x in items)),
        targets=sum(len(x["verify"]) for x in items),
        missingSlots=sum(len(x["missing"]) for x in items),
        ego=(
            dict(
                complete=state["complete"], next=state["next"], stage=plan["nextStage"]
            )
            if state
            else None
        ),
        protected=plan["checkpointProtected"],
        reason=plan["reason"],
        handoff=plan["handoffSource"],
        next=plan["next"] if plan["checkpointProtected"] else first,
        onlineStarted=False,
        items=items,
    )


def sheets(doc):
    overview = []
    queue = []
    prices = []
    for p in doc["items"]:
        q = p["pricing"]
        prefix = [p["code"], p["alias"]]
        overview.append(
            prefix
            + [
                p["id"],
                p["source"],
                p["grade"],
                p.get("main"),
                p.get("detail"),
                p.get("reviews"),
                p.get("usable"),
                p.get("references"),
                q.get("selected"),
                "、".join(p["fields"]) or p["action"],
                p["online"],
            ]
        )
        if q:
            prices.append(
                prefix
                + [
                    q["search"],
                    q["tag"],
                    q["searchAt"],
                    q["display"],
                    q["at"],
                    q["selected"],
                    None,
                    "。".join(q["notes"]) or "见规格核价表，未核结算",
                ]
            )
        for task in p["fields"]:
            if task == "代表规格核价":
                for v in p["verify"]:
                    queue.append(
                        prefix
                        + [
                            task,
                            v["n"],
                            v["sid"],
                            v["label"],
                            v["regular"],
                            v["offer"],
                            p["online"],
                        ]
                    )
            elif task.startswith("缺图"):
                for v in p["missing"]:
                    queue.append(
                        prefix
                        + [
                            task,
                            v["n"],
                            "",
                            v["key"] + " · 仅比对原链接，未确认不补写",
                            None,
                            None,
                            p["online"],
                        ]
                    )
            else:
                queue.append(
                    prefix + [task, None, "", "仅补缺失字段", None, None, p["online"]]
                )
    yield (
        "采集进度",
        "编号|商品|商品 ID|主来源|等级|主图|详情图|保存评价|纳入|参考标价数|选中核价数|尚待处理|在线状态",
        [9, 21, 18, 22, 9, 8, 10, 11, 9, 14, 13, 37, 22],
        overview,
    )
    if prices:
        yield (
            "价格复核",
            "编号|商品|搜索价|搜索价签|搜索时间|页面或扩展概览原文|商品采集时间|已选核价数|结算价（未取得留空）|差异与口径",
            [8, 21, 11, 15, 24, 34, 24, 15, 17, 44],
            prices,
        )
    if queue:
        yield (
            "补采清单",
            "编号|商品|字段|原序号|SKU ID|待核规格或图号|参考标价|优惠展示|在线状态",
            [8, 20, 20, 11, 19, 48, 13, 13, 22],
            queue,
        )


def panel(doc):
    from html import escape as h

    summary = "本次为离线回放。" if doc["replay"] else ""
    if doc["protected"]:
        summary += "原任务遇到暂停条件，所有在线操作已暂停。"
    summary += f"市场样本 {doc['market']} 个，商品资料覆盖 {doc['covered']}/{doc['planned']} 款，已选代表规格核价 {doc['verified']} 款，报告纳入 {doc['reported']} 款。"
    if doc["ego"]:
        summary += f"原 EGO 整款完成 {doc['ego']['complete']}/{doc['planned']} 款。"
    if not doc["protected"] and not doc["next"]:
        summary += "当前无待执行的自动补查。"
    rows = []
    for item in doc["items"]:
        q = item["pricing"]
        tags = "、".join(item["fields"]) or item["action"]
        rows.append(
            "<tr>"
            + "".join(
                "<td>" + h(str(v)) + "</td>"
                for v in [
                    item["alias"],
                    item["grade"],
                    item["source"],
                    q.get("search") or "—",
                    q.get("display") or "—",
                    tags,
                ]
            )
            + "</tr>"
        )
    return (
        "<section><h2>采集进度与待核字段</h2><p>"
        + summary
        + '</p><div style="overflow:auto"><table style="min-width:650px"><thead><tr><th>商品</th><th>等级</th><th>主来源</th><th>搜索价</th><th>商品展示</th><th>后续工作</th></tr></thead><tbody>'
        + "".join(rows)
        + "</tbody></table></div><p>价格单位为元。搜索价与商品展示时间、优惠条件及对应选项可能不同。选中核价不代表结算价。</p><small>A 已核可用，B 局部待核，C 缺关键资料，D 须重查身份或来源。详情见底表前三张工作表。</small></section>"
    )
