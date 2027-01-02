"""V2.0. Offline decision reports from verified gallery folders."""

from operations import blank20, prepare20, without_reviews, DOCS, CENTER
from launch import TOOLS, make_tools, blank
import argparse
import json
import os
import tempfile
from pathlib import Path
from decision import OUTPUTS, draft, deliverables, attach, sheets, recall
from zipfile import ZipFile, ZIP_DEFLATED
from html import escape
from insight_data import archive, check, digest, read, seed, prepare

ASSETS = Path(__file__).resolve().parents[1] / "assets"
HTML = "深度竞品分析.html"
BOOK = "分析底表.xlsx"


def additions(record):
    """Use the same file selection for rendering, verification and packaging."""
    version = record["version"]
    if version == "1.7":
        return [], []
    if version in ("1.8", "1.9"):
        return OUTPUTS, TOOLS if version == "1.9" else []
    mode = record.get("extras", "all")  # Archived V2 reports always included all tools.
    check(version == "2.0" and mode in ("product", "business", "all"), "交付范围错误")
    if mode == "product":
        return OUTPUTS + DOCS[:1], TOOLS[:2]
    if mode == "business":
        return DOCS[1:], [CENTER]
    return OUTPUTS + DOCS, TOOLS + [CENTER]


def pack(data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return raw.replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026")


def summary(d):
    rows = d["reviews"]
    good = [r for r in rows if not r["exclude"]]
    return dict(
        version=d["version"],
        **({"roles": d["roles"]} if d.get("roles") else {}),
        **({"extras": d["extras"]} if "extras" in d else {}),
        **({"patch": d.get("patch", "2.0.1")} if "factDigest" in d else {}),
        snapshot=d["snapshot"],
        market=len(d["cards"]),
        products=len(d["items"]),
        selectedProducts=sum(it["selected"] > 0 for it in d["items"].values()),
        prices={
            q: sum(x["basis"] == q for x in d["skus"].values())
            for q in ["选中价", "标价", "排除", "待核"]
        },
        reviews=len(rows),
        included=len(good),
        excluded=len(rows) - len(good),
        sameWindow=d["cut"],
        includedWindow=sum(r["n"] <= d["cut"] for r in good),
        sameText=sum(bool(r["duplicate"]) for r in good),
        main=sum(a["kind"] == "主图" for a in d["photos"].values()),
        detail=sum(a["kind"] == "详情" for a in d["photos"].values()),
        imageClasses=sum(len(b["detail"]) for b in d["plan"]["brands"].values()),
        changes=len(d["plan"]["edits"]),
        checkpoint=d["checkpoint"],
        **(
            {
                "exactScopes": d["release"]["groups"],
                "orderChecks": len(d["release"]["order"]),
                "tools": additions(d)[1],
            }
            if d["version"] in ("1.9", "2.0")
            else {}
        ),
        **(
            {
                "directIncluded": d["metrics"]["mainScope"],
                "noTheme": d["metrics"]["unassigned"],
                "signals": d["metrics"]["signals"],
            }
            if d["version"] in ("1.8", "1.9", "2.0")
            else {}
        ),
    )


def export_table(path, d):
    import xlsxwriter

    p = d["plan"]
    with xlsxwriter.Workbook(path, {"strings_to_urls": False, "strings_to_formulas": False}) as book:
        header = book.add_format(
            {"bold": True, "font_color": "#FFFFFF", "bg_color": "#10473F", "valign": "vcenter"}
        )
        cell = book.add_format({"valign": "top", "text_wrap": True})
        money = book.add_format({"num_format": "0.00", "valign": "top"})

        def tab(title, heads, widths, rows):
            ws = book.add_worksheet(title)
            ws.set_row(0, 26)
            ws.write_row(0, 0, heads.split("|"), header)
            for c, w in enumerate(widths):
                ws.set_column(c, c, w)
            ws.freeze_panes(1, 1)
            j = 0
            for j, row in enumerate(rows, 1):
                ws.set_row(j, 48)
                for col, x in enumerate(row):
                    ws.write(j, col, x, money if isinstance(x, float) else cell)
            if j:
                ws.autofilter(0, 0, j, len(widths) - 1)

        tab(
            "决策",
            "主题|建议",
            [25, 108],
            p["decisions"] + [["前提", p["hypothesis"]], ["限制", p["limit"]]],
        )
        tab(
            "搜索",
            "位次|ID|店铺|标题|卡片价|价签|付款原文|推广跳转域",
            [9, 19, 30, 58, 12, 13, 20, 17],
            (
                [i["n"], i["id"], i["shop"], i["title"], i["price"], i["tag"], i["pay"], i["via"]]
                for i in d["cards"]
            ),
        )
        tab(
            "功能矩阵",
            "商品|定位|" + "|".join(p["axes"]),
            [19, 25] + [32] * len(p["axes"]),
            ([k + " " + b["name"], b["segment"], *b["features"]] for k, b in p["brands"].items()),
        )
        tab(
            "规格价格",
            "编号|商品|规格|口径|元|备注|记录时间",
            [12, 22, 65, 15, 13, 44, 26],
            (
                [
                    s["key"],
                    p["brands"][s["k"]]["name"],
                    s["label"],
                    s["basis"],
                    s["amount"],
                    s["note"],
                    s["at"],
                ]
                for s in d["skus"].values()
            ),
        )
        tab(
            "价格来源",
            "商品|搜索价|价签|页面或扩展概览|代表编号|代表规格|口径|代表价|资料等级",
            [21, 15, 14, 37, 14, 48, 15, 15, 14],
            (
                [
                    k + " " + b["name"],
                    (d["items"][k]["card"] or {}).get("price"),
                    (d["items"][k]["card"] or {}).get("tag"),
                    d["items"][k].get("display"),
                    b["primary"],
                    s.get("label"),
                    s.get("basis"),
                    s.get("amount"),
                    d["items"][k].get("grade"),
                ]
                for k, b in p["brands"].items()
                for s in [d["skus"].get(b["primary"], {})]
            ),
        )
        tab(
            "配置对照",
            "对照|左|右|类型|口径|右减左（元）|限制",
            [28, 10, 10, 13, 12, 18, 74],
            (
                [
                    t,
                    a,
                    b,
                    kind,
                    d["skus"][a]["basis"],
                    round(d["skus"][b]["amount"] - d["skus"][a]["amount"], 2),
                    note,
                ]
                for t, a, b, kind, note in p["pairs"]
            ),
        )
        tab(
            "主题口径",
            "主题|倾向|旧标签|本批定义",
            [23, 14, 40, 80],
            ([t, v[0], "、".join(v[1]), v[2]] for t, v in p["themes"].items()),
        )
        tab(
            "逐条评价",
            "编号|日期|规格|正文|追评|排除原因|原主题|本批主题|同文首条|修订理由",
            [11, 20, 48, 82, 60, 32, 32, 34, 14, 36],
            (
                [
                    r["key"],
                    r["date"],
                    r["sku"],
                    r["body"],
                    r["more"],
                    r["exclude"],
                    "、".join(r["rawTags"]),
                    "、".join(r["tags"]),
                    r["duplicate"],
                    r.get("why", ""),
                ]
                for r in d["reviews"]
            ),
        )

        def counts():
            for k in d["items"]:
                all_rows = [r for r in d["reviews"] if r["k"] == k and not r["exclude"]]
                for group, rs in [
                    ("纳入", all_rows),
                    ("等窗口", [r for r in all_rows if r["n"] <= d["cut"]]),
                    ("同文留首条", [r for r in all_rows if not r["duplicate"]]),
                ]:
                    for t in p["themes"]:
                        hits = [r["key"] for r in rs if t in r["tags"]]
                        yield k, group, t, len(rs), len(hits), " ".join(hits)

        tab("敏感性", "商品|范围|主题|纳入分母|命中数|评价编号", [12, 19, 28, 13, 12, 85], counts())
        tab(
            "图片",
            "图号|位置|逐图判读或主任务|宽|高|摘要",
            [15, 12, 56, 11, 11, 72],
            (
                [
                    s["key"],
                    s["kind"],
                    p["brands"][s["k"]]["main" if s["kind"] == "主图" else "detail"][s["key"]],
                    s["w"],
                    s["h"],
                    s["sha"],
                ]
                for s in d["photos"].values()
            ),
        )
        if p["journey"]:
            tab("旅程", "步骤|顾虑|证据|建议", [18, 34, 47, 57], p["journey"])
        if p["opportunities"]:
            tab("机会", "顺序|机会|需求证据|竞品覆盖|成本与价值|验证和放弃条件",
                [10, 23, 40, 35, 35, 47], p["opportunities"])
        if p["strategies"]:
            tab("三案" if len(p["strategies"]) == 3 else "方案", "方向|适用条件|产品与价格|投入重点|停损条件", [19, 25, 46, 45, 47], p["strategies"])
        if p["actions"]:
            tab("行动", "责任人|任务|交付物|决策标准", [17, 35, 45, 52], p["actions"])

        if "metrics" in d:
            sheets(tab, d)


def render_html(d):
    extras = d.get("extras")
    css = (ASSETS / "insights.css").read_text()
    js = (ASSETS / "insights.js").read_text()
    if extras:
        for name in ("decision", "workbench", "operations"):
            css += "\n" + (ASSETS / (name + ".css")).read_text()
        js = js.replace("/*decision*/", "\n".join(
            (ASSETS / (name + ".js")).read_text()
            for name in ("decision", "workbench", "operations", "exchange")
        ))
    body = (ASSETS / "insights.html").read_text()
    edition = d.get("roles")
    if edition in ("integrated", "five"):
        from roles import reports
        css += "\n" + (ASSETS / "reading.css").read_text()
        # Keep the previous edition byte-for-byte reproducible for archived manifests.
        if edition == "five":
            css += "\n" + (ASSETS / "five.css").read_text()
        js += "\n" + (ASSETS / ("five.js" if edition == "five" else "reading.js")).read_text()
    body = body.replace("/*style*/", css).replace("/*script*/", js)
    body = body.replace("<!--title-->", escape(d["plan"]["category"] + " · 竞品研究 V2.0.5"))
    if edition in ("integrated", "five"):
        body = body.replace("<body>", '<body class="edition" data-view="overview">' + reports(d), 1)
    return body.replace("<!--data-->", pack(d), 1)


def build(source, notes, target, extras=None, roles=False):
    from validate_report import verify

    plan = read(notes)
    if not roles:
        plan.pop("roles", None)
        plan.pop("briefing", None)
    if not extras:
        for key in ("decision", "launch", "operations"):
            plan.pop(key, None)
    d = prepare(archive(source), plan)
    if extras:
        d = prepare20(attach(d))
        d["extras"] = extras
    elif not any(not r["exclude"] for r in d["reviews"]):
        check(not plan["themes"] and not plan["voices"], "无有效评价，请清空主题和摘录")
        d["plan"] = without_reviews(plan)
    docs, tools = additions(d)
    if roles:
        d["roles"] = "five"
    target = target.resolve()
    check(
        not target.exists() and not target.is_relative_to(source.resolve()), "用资料目录以外的新目录输出"
    )
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        folder = Path(tmp) / "report"
        folder.mkdir()
        body = render_html(d)
        (folder / HTML).write_text(body, encoding="utf-8")
        export_table(folder / BOOK, d)
        if extras:
            texts = deliverables(d)
            for name in docs:
                (folder / name).write_text(texts[name], encoding="utf-8")
            make_tools(d, folder, tools)
        stats = summary(d)
        stats["files"] = {
            n: digest((folder / n).read_bytes()) for n in (HTML, BOOK, *docs, *tools)
        }
        (folder / "核验.json").write_text(json.dumps(stats, ensure_ascii=False, indent=2))
        verify(folder)
        folder.rename(target)
    return stats


def bundle(folder):
    from validate_report import verify

    stats = verify(folder)
    dest = folder.parent / (folder.name + ".zip")
    files = [folder / x for x in (*stats["files"], "核验.json")]
    pdf = folder / "深度竞品分析.pdf"
    if pdf.exists() or pdf.is_symlink():
        check(stats.get("print") and not pdf.is_symlink(), "缺少打印核验，请在新批次用配套脚本打印")
        files.append(pdf)
    with ZipFile(dest, "x", ZIP_DEFLATED, compresslevel=4) as z:
        for f in files:
            z.write(f, folder.name + "/" + f.name)
    with ZipFile(dest) as z:
        check(all(z.read(folder.name + "/" + f.name) == f.read_bytes() for f in files), "压缩包内容不符")
    return {"zip": str(dest), "files": len(files)}


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    menus = parser.add_subparsers(dest="action", required=True)
    for command, keys in [
        ("init", "source plan"),
        ("audit", "source plan"),
        ("upgrade", "source previous plan"),
        ("build", "source plan target"),
        ("bundle", "target"),
    ]:
        sub = menus.add_parser(command)
        for key in keys.split():
            sub.add_argument(key, type=Path)
        if command in ("init", "build"):
            sub.add_argument("--roles", action="store_true", help="完整报告，含负责人、运营、视觉、开发采购、文案、证据与研究全文。先按 references/roles.md 填稿")
            sub.add_argument("--extras", choices=("product", "business", "all"),
                             help="仅按需附加新品开发、经营复盘或全套协作文件")
    args = parser.parse_args()
    if args.action == "audit":
        doc = prepare(archive(args.source), read(args.plan))
        unclassified = [r["key"] for r in doc["reviews"] if not r["exclude"] and not r["tags"]]
        print(
            json.dumps(
                dict(
                    included=sum(not r["exclude"] for r in doc["reviews"]),
                    unclassified=unclassified,
                    keywordReview=recall(doc),
                ),
                ensure_ascii=False,
            )
        )
    elif args.action in ("init", "upgrade"):
        base = archive(args.source)
        if args.action == "init":
            plan = seed(base)
            if args.roles:
                from roles import blank as role_notes, blank_briefing
                plan.setdefault("headline", "")
                plan["roles"] = role_notes(plan)
                plan["briefing"] = blank_briefing()
        else:
            previous = read(args.previous)
            if previous.get("snapshot") != base["snapshot"]:
                old = archive(args.source, legacy=True)
                check(previous.get("snapshot") in (old["snapshot"], old["factDigest"]),
                      "旧稿与归档不符，请重新初始化并核对")
                previous["snapshot"] = base["snapshot"]
                print("旧稿未完整绑定参数和时间。请逐项复核参数、核价时间、查询、进度及来源后再生成。")
            plan = prepare(base, previous)["plan"]
        if args.action == "upgrade" or args.extras:
            plan.setdefault("launch", blank())
            plan["operations"] = {**blank20(), **plan.get("operations", {})}
            plan.setdefault("decision", draft(plan))
        if args.action == "upgrade" and not plan["decision"]["audited"]:
            plan["decision"]["audited"] = {
                r["key"]: "" for r in base["reviews"] if not r["exclude"] and not r["tags"]
            }
        check(not args.plan.resolve().is_relative_to(args.source.resolve()), "分析稿放在新工作目录")
        with args.plan.open("x", encoding="utf-8") as f:
            json.dump(plan, f, ensure_ascii=False, indent=2)
        print(args.plan)
    else:
        result = (
            build(args.source, args.plan, args.target, args.extras, args.roles)
            if args.action == "build" else bundle(args.target)
        )
        print(json.dumps(result, ensure_ascii=False))
