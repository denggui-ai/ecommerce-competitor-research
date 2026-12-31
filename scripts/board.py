"""Self-contained interactive board. Embed only display fields, never active markup."""

import base64
import hashlib
import json
from html import escape
from pathlib import Path
from statistics import median
from string import Template


def dashboard(folder, notes, m, products, partial):
    tpl = Path(__file__).resolve().parent.parent / "assets"
    ui = (tpl / "board.js").read_text(encoding="utf-8")
    digest = base64.b64encode(hashlib.sha256(ui.encode()).digest()).decode()
    by_id = {p["id"]: p for p in products}
    picks = notes.get("candidates") or products
    lookup = {v["id"]: (chr(65 + i), v) for i, v in enumerate(picks)}
    if len(picks) > 26 or len(lookup) != len(picks):
        raise ValueError("Duplicate or excessive candidates")
    rows = []
    for x in m["rows"] if m else products:
        v = by_id.get(x["id"])
        c, p = lookup.get(x["id"], ("", {}))
        row = dict(
            id=x["id"],
            title=x["title"],
            shop=x["shop"],
            url=x["url"],
            code=c,
            name=p.get("alias", ""),
            reason=p.get("role", ""),
            thumb="",
            hasData=bool(v),
            evidence="仅搜索卡片",
            display=x["display"],
        )
        if m:
            row.update(
                {k: x[k] for k in ("kind", "n", "price", "tag", "pay", "lower", "band")}
            )
            row["via"] = "simba" in x["source"]
        else:
            row.update(
                n=None,
                price=None,
                band="",
                via=False,
                tag="",
                pay="",
                lower=None,
                kind="",
            )
        if v:
            image = next((a for a in v["assets"] if a["kind"] == "主图"), None)
            if image:
                row["thumb"] = v["dir"] + "/" + image["file"]
            entry = next(
                (
                    item
                    for item in notes.get("_fields", {}).get("items", [])
                    if item["id"] == x["id"]
                ),
                None,
            )
            row["evidence"] = (
                (entry["grade"] + " 级 · " if entry else "")
                + f"{len(v['assets'])} 张图 · "
                + (
                    f"{len(v['sku'])} 个规格"
                    if v["sku"]
                    else f"{len(v['extension'])} 个导出选项"
                    if v.get("extension")
                    else "规格待核"
                )
                + " · "
                + (f"{len(v['reviews'])} 条评价" if v["reviews"] else "评价待采")
                + (" · 待补" if v["issues"] else "")
            )
        rows.append(row)
    if set(lookup) - {x["id"] for x in rows}:
        raise ValueError("Candidate not in input")

    def stats(items):
        nums = [x["price"] for x in items if x["price"] is not None]
        value = f"{median(nums):.2f} 元" if nums else "待核"
        return f"{len(items)} 款，中位数{value}"

    summary = f"搜索去重后 {len(rows)} 款，来自 {m['shops']} 家店。 " if m else ""
    if picks:
        summary += f"入选 {len(picks)} 款。"
        if products or partial:
            summary += f"已纳入 {len(products)} 款详情，{sum(len(p['reviews']) for p in products)} 条评价。"
    if notes.get("_fields"):
        doc = notes["_fields"]
        summary += f" 已选核价 {doc['verified']}/{doc['planned']} 款，待核 {doc['targets']} 个代表规格。"
        if doc["protected"]:
            summary += " 原任务暂停，仅处理本地数据。"
    if notes.get("_intake"):
        summary += " 本地核对单列。" + escape(notes["_intake"]) + "。"
    reports = "".join(
        f'<a href="{k}.pdf">{k}报告</a>'
        for k, show in [("市场调研", m), ("深度竞品", products)]
        if show and (folder / (k + ".pdf")).is_file()
    )
    times = [p["at"] for p in products]
    plain = [x for x in rows if not x["via"]]
    page = Template((tpl / "board.html").read_text(encoding="utf-8")).substitute(
        title=escape(notes["title"]),
        stamp=escape(
            m["at"] if m else " 至 ".join(dict.fromkeys([min(times), max(times)]))
        ),
        summary=summary,
        state=("离线回放 · " if notes.get("replay") else "")
        + ("阶段成果 · 尚有缺口" if partial else "本批调研"),
        basis="卡片显示搜索价" if m else "卡片显示详情页或扩展概览价格，核价口径见底表",
        no_market="" if m else "hidden",
        no_picks="" if picks else "hidden",
        sensitivity=f"本次搜索共{stats(rows)}。排除 {len(rows) - len(plain)} 条推广跳转链接后，剩余{stats(plain)}。",
        insight=escape(
            notes.get(
                "board_note", "可切换筛选条件，检查判断是否依赖特定排序或流量来源。"
            )
        ),
        digest=digest,
        ui=ui,
        reports=reports,
        sample=json.dumps(rows, ensure_ascii=False, allow_nan=False).replace(
            "<", r"\u003c"
        ),
    )
    with (folder / "选款看板.html").open("x", encoding="utf-8") as f:
        f.write(page)
