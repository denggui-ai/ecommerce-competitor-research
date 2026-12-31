"""Export local evidence, analysis and an offline gallery."""

from pathlib import Path
from html import escape
from zipfile import ZipFile, ZIP_DEFLATED
import argparse
import os
import textwrap
from data import read, write, market, product
from progress import status, stages
from archive import publish, verify


def workbook(path, market, products, notes, evidence=None):
    import xlsxwriter

    book = xlsxwriter.Workbook(
        path, {"strings_to_urls": False, "strings_to_formulas": False}
    )

    def fmt(**kw):
        return book.add_format(
            dict(font_name="Microsoft YaHei", font_size=10, valign="vcenter", **kw)
        )

    header = fmt(bg_color="#15374A", font_color="white", bold=True)
    bg = [
        fmt(text_wrap=True, font_color="#173449", bg_color=c)
        for c in ("#FFFFFF", "#EDF6F4")
    ]
    link = fmt(font_color="#00756F", underline=True)

    def add(name, heads, widths, records):
        sheet = book.add_worksheet(name)
        sheet.hide_gridlines(2)
        sheet.set_tab_color("#138178")
        sheet.freeze_panes(1, 1)
        sheet.set_row(0, 31)
        sheet.write_row(0, 0, heads.split("|"), header)
        assert len(heads.split("|")) == len(widths)
        for j, w in enumerate(widths):
            sheet.set_column(j, j, w)
        i = 0
        for i, row in enumerate(records, 1):
            assert len(row) == len(widths)
            lines = 1
            for j, val in enumerate(row):
                if isinstance(val, tuple):
                    title, url = val
                    if url and url.startswith("https://"):
                        sheet.write_url(i, j, url, link, title)
                    continue
                if isinstance(val, str):
                    lines = max(
                        lines,
                        sum(
                            max(1, len(textwrap.wrap(s, max(1, int(widths[j] * 0.48)))))
                            for s in val.splitlines()
                        ),
                    )
                    sheet.write_string(i, j, val, bg[i % 2])
                else:
                    sheet.write(i, j, val, bg[i % 2])
            sheet.set_row(i, min(405, max(30, lines * 17 + 10)))
        if i:
            sheet.autofilter(0, 0, i, len(widths) - 1)

    blocks = []
    for p in notes.get("market", []) + notes.get("deep", []):
        blocks.extend((p["title"], h, t) for h, t in p["sections"])
    for p in products:
        blocks.extend((p["alias"], h, t) for h, t in p["sections"])
    if notes.get("_fields"):
        from fieldplan import sheets

        for args in sheets(notes["_fields"]):
            add(*args)
    if blocks:
        add("研究结论", "模块|议题|判断与证据", [28, 32, 96], blocks)
    elif evidence:
        summary = [("处理结果", k, n) for k, n in evidence["summary"].items()]
        summary.extend(("资料类型", k, n) for k, n in evidence["kinds"].items())
        add("核对概览", "维度|分类|行数", [24, 32, 14], summary)
    if market:
        add(
            "搜索样本",
            "位次|商品 ID|商品标题|类型线索|展示价|原始价格|价签|价格带（元）|页面热度|付款人数下限|店铺|发货地|来源域|推广标记|商品|主图|采集时间",
            [8, 20, 48, 18, 11, 12, 14, 18, 18, 16, 27, 17, 26, 13, 10, 10, 24],
            (
                [
                    r["n"],
                    r["id"],
                    r["title"],
                    r["kind"],
                    r["price"],
                    r["display"],
                    r["tag"],
                    r["band"],
                    r["pay"],
                    r["lower"],
                    r["shop"],
                    r["area"],
                    r["source"],
                    "有" if r["ad"] else "未标出",
                    ("直达", r["url"]),
                    ("查看", r["pic"]),
                    market["at"],
                ]
                for r in market["rows"]
            ),
        )
        add(
            "价格带",
            "展示价（元）|去重商品数|有付款标签|无付款标签",
            [22, 16, 17, 18],
            (
                [
                    k,
                    n,
                    sum(
                        x["lower"] is not None for x in market["rows"] if x["band"] == k
                    ),
                    sum(x["lower"] is None for x in market["rows"] if x["band"] == k),
                ]
                for k, n in market["bands"].items()
            ),
        )
    if products:
        add(
            "竞品对照",
            "编号|商品|选取理由|店铺|页面标题|页面价|参数原文|采集时间|条数|含追评|纳入|折叠提示|采样截止|商品页|缺口",
            [9, 21, 36, 26, 45, 25, 44, 24, 9, 9, 9, 34, 26, 12, 28],
            (
                [
                    p["code"],
                    p["alias"],
                    p["role"],
                    p["shop"],
                    p["title"],
                    p["display"],
                    p["params"],
                    p["at"],
                    len(p["reviews"]),
                    p["follow"],
                    p["usable"],
                    p["fold"],
                    p["status"],
                    ("商品页", p["url"]),
                    " / ".join(p["issues"]),
                ]
                for p in products
            ),
        )
        add(
            "规格核价",
            "商品|编号|归类|选项原文|同时选中|页面原文|价格（元）|状态|核价时间（原始记录）",
            [22, 10, 26, 52, 52, 24, 14, 16, 32],
            (
                [
                    p["alias"],
                    p["code"] + str(i),
                    s["role"],
                    s["label"],
                    " / ".join(s["selected"]),
                    s["price"],
                    s["amount"],
                    "选中" if s["verified"] else "待核",
                    s.get("at") or "历史记录，时间未单列",
                ]
                for p in products
                for i, s in enumerate(p["sku"], 1)
            ),
        )
        add(
            "评价编码",
            "编号|商品|日期|已购规格|正文|追评|排除原因|主题|采样时间",
            [12, 20, 19, 38, 69, 45, 22, 34, 25],
            (
                [
                    r["key"],
                    p["alias"],
                    r["date"],
                    r["sku"],
                    r["body"],
                    r["more"],
                    r["exclude"],
                    " / ".join(r["tags"]),
                    p["review_at"] or "历史记录",
                ]
                for p in products
                for r in p["reviews"]
            ),
        )
        add(
            "主题计数",
            "主题（可多选）|" + "|".join(p["code"] + " 提及数" for p in products),
            [30] + [18] * len(products),
            [
                [t] + [p["topics"].get(t, 0) for p in products]
                for t in sorted({t for p in products for t in p["topics"]})
            ],
        )
        add(
            "图片索引",
            "编号|商品|类别|本地文件|宽|高|来源|SHA256",
            [15, 20, 13, 49, 10, 10, 14, 71],
            (
                [
                    a["key"],
                    p["alias"],
                    a["kind"],
                    p["dir"] + "/" + a["file"],
                    a["w"],
                    a["h"],
                    ("图片链接", a["src"]),
                    a["sha256"],
                ]
                for p in products
                for a in p["assets"]
            ),
        )
    filtered = [
        [p["code"], p["alias"], k, v, p["source"]]
        for p in products
        for k, v in p["filtered"]
    ]
    if filtered:
        add(
            "图片排除", "商品|款名|原图号|排除原因|来源", [10, 25, 15, 44, 24], filtered
        )
    if evidence:
        from intake import WIDTH

        if evidence.get("shopSku"):
            from shopprism import HEAD as SKU_HEAD, WIDTH as SKU_WIDTH

            add("扩展规格", "|".join(SKU_HEAD), SKU_WIDTH, evidence["shopSku"])
        positions = [
            [
                s["source"],
                s["itemId"],
                v["label"],
                v["n"],
                v["status"],
                v.get("sha256", ""),
            ]
            for s in evidence.get("shopprism", [])
            for v in s["slots"]
        ]
        if positions:
            add(
                "扩展图位",
                "来源|商品 ID|图组|原序号|筛查结果|文件 SHA256",
                [21, 19, 14, 12, 20, 72],
                positions,
            )
        add("来源核对", "|".join(evidence["columns"]), WIDTH, evidence["rows"])
    book.close()


def gallery(folder, notes, market, products):
    def h(s):
        return escape(str(s), quote=True)

    parts = [
        """<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src 'self' file:;style-src 'unsafe-inline';">
    <title>竞品调研 · 离线证据库</title><style>
    body{margin:auto;max-width:1120px;background:#f3f5f2;color:#133543;font:16px/1.7 system-ui;padding:24px}
    h1{font-size:clamp(25px,4vw,46px);letter-spacing:-.04em;line-height:1.25}h2{margin:6px 0}h3{color:#087269}
    section,details{background:white;border-radius:12px;padding:18px;margin:16px 0}small{color:#48616a}
    a{color:#006b61;font-weight:600}nav{display:flex;gap:16px;flex-wrap:wrap}nav a{padding:5px 12px;background:#dfede6;border-radius:8px}
    img{object-fit:contain;width:100%;max-height:330px}figure{margin:0;text-align:center;background:#f5f6f5;padding:6px;border-radius:6px}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(166px,100%),1fr));gap:9px}
    summary{font-weight:bold;cursor:pointer;color:#086d66}
    table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:8px;border-bottom:1px solid #dce5e3;overflow-wrap:anywhere}
    p{overflow-wrap:anywhere}li{margin-bottom:14px}hr{border:none;border-top:1px solid #e7edec}
    </style><body id="top"><small>ECOMMERCE &nbsp; / &nbsp; FIELD NOTES</small>""",
        "<h1>"
        + h(notes["title"])
        + '</h1><nav><a href="选款看板.html">选款看板</a><a href="调研底表.xlsx">Excel 底表</a>',
    ]
    for enabled, name in ((market, "市场调研"), (products, "深度竞品")):
        if enabled and (folder / (name + ".pdf")).is_file():
            parts.append(f'<a href="{name}.pdf">{name}报告</a>')
    for p in products:
        parts.append(f'<a href="#{p["code"]}">{h(p["alias"])}</a>')
    if notes.get("_intake"):
        parts.append('<a href="来源核对.json">来源核对记录</a>')
    parts.append("</nav>")
    if notes.get("_fields"):
        from fieldplan import panel

        parts.append(panel(notes["_fields"]))
    if notes.get("_intake"):
        parts.append(
            "<section><h2>本地资料交叉核对</h2><p>"
            + h(notes["_intake"])
            + "。来源表保留原始记录。详情按商品指定的单一来源统计，跨源核对行不累加为新样本。</p></section>"
        )

    def section(blocks):
        return "".join(f"<h3>{h(a)}</h3><p>{h(b)}</p>" for a, b in blocks)

    for page in notes.get("market", []) + notes.get("deep", []):
        parts.append(
            "<section><h2>"
            + h(page["title"])
            + "</h2>"
            + section(page["sections"])
            + "</section>"
        )
    for p in products:
        base = p["dir"] + "/"
        parts.append(f'''<section id="{p["code"]}"><small>{p["code"]}　/　{h(p["role"])}　·　{h(p["at"])}</small>
        <h2>{h(p["alias"])}</h2><a href="{h(p["url"])}">{h(p["title"])}</a>
        <p>{h(" / ".join(p["issues"]))}</p>''')

        def grid(kind):
            parts.append('<div class="grid">')
            for a in p["assets"]:
                if a["kind"] != kind:
                    continue
                file = h(base + a["file"])
                parts.append(
                    f'''<figure><a href="{file}"><img loading="lazy" alt="{a["key"]}" src="{file}"></a><figcaption>{a["key"]}</figcaption></figure>'''
                )
            parts.append("</div>")

        parts.append("<small>证据来源　" + h(p["source"]) + "</small>")
        if p["filtered"]:
            parts.append(
                "<p>筛除　"
                + h("、".join(k + " " + v for k, v in p["filtered"]))
                + "</p>"
            )
        grid("主图")
        parts.append(section(p["sections"]))
        if p["extension"]:
            parts.append(
                "<p>扩展导出原序，标价与优惠价分开，均未核实成交。完整 ID 见底表。</p><table><tr><th>原序</th><th>选项</th><th>标价</th><th>优惠价</th><th>核对</th></tr>"
            )
            for row in p["extension"]:
                values = [
                    row[2],
                    row[4],
                    *[f"¥{v:.2f}" if v is not None else "—" for v in row[5:7]],
                    row[8],
                ]
                parts.append(
                    "<tr>" + "".join("<td>" + h(v) + "</td>" for v in values) + "</tr>"
                )
        else:
            parts.append(
                "<table><tr><th>规格归类</th><th>选项</th><th>页面价格</th><th>核价时间</th></tr>"
            )
            for s in p["sku"]:
                parts.append(
                    f"<tr><td>{h(s['role'])}</td><td>{h(s['label'])}</td><td>{h(s['price'])}</td><td>{h(s.get('at') or '历史记录，时间未单列')}</td></tr>"
                )
        parts.append("</table><p>" + h(p["params"]) + "</p><nav>")
        for f in p["strips"]:
            parts.append(f'<a href="{base + f}">{f}</a>')
        parts.append("</nav><details><summary>逐张查看图文详情</summary>")
        grid("详情")
        parts.append(f"""</details><details><summary>查看 {len(p["reviews"])} 条评价，纳入 {p["usable"]} 条，含追评 {p["follow"]} 条</summary>
           <p>{h(p["review_at"] or "")} · {h(p["order"])} · {h(p["fold"])} · {h(p["status"])}</p>""")
        for r in p["reviews"]:
            parts.append(f"""<hr><small>{r["key"]}　{h(r["date"])}　{h(r["sku"])}</small><p>{h(r["body"])}</p>
            <p>{h(r["more"])}</p><small>{h(r["exclude"] or " / ".join(r["tags"]))}</small>""")
        parts.append('</details><a href="#top">回到开头</a></section>')
    (folder / "打开调研.html").write_text(
        "\n".join(parts) + "</body></html>", encoding="utf-8"
    )


def build(raw, analysis, dest, partial=False, *, inputs=(), image_root=None,
          pdf=True, pack=True):
    """No destination means return the field ledger without producing a report.

    Direct callers retain the original export options. CLI attachments are opt-in.
    """
    planning = dest is None
    partial = partial or planning
    if planning and not (raw / "plan.json").is_file():
        raise ValueError("Use the original plan for field checks")
    notes = read(analysis)
    notes.pop("_intake", None)
    if image_root and not inputs:
        raise ValueError("Supply the input workbook or image index")
    evidence = None
    if inputs:
        from intake import reconcile

        evidence = reconcile(inputs, image_root, raw)
        notes["_intake"] = "，".join(
            f"{k} {v} 条" for k, v in evidence["summary"].items()
        )
    archive = dest.with_name(dest.name + ".zip") if pack and dest else None
    if archive and archive.exists():
        raise FileExistsError(archive.name)
    cards = raw / "cards.json"
    if cards.is_symlink():
        raise ValueError("Linked search input")
    if planning:
        m = market(read(cards), None) if cards.exists() else None
    else:
        m = market(read(cards), notes) if notes.get("market") or notes.get("bands") else None
    specs = notes.get("products", [])
    if planning and not specs:
        raise ValueError("List available products and their sources in products")
    if not planning and (not (m or specs) or (notes.get("deep") and not specs)):
        raise ValueError("Match mode to available report pages")
    if not planning and pdf and ((m and not notes.get("market")) or (specs and not notes.get("deep"))):
        raise ValueError("Base PDF requires matching market/deep pages")
    if len({p["id"] for p in specs}) != len(specs) or len(specs) > 26:
        raise ValueError("Use distinct IDs in batches of up to 26")
    selected = notes.get("candidates") or specs
    ids = [s["id"] for s in specs]
    expected = [s["id"] for s in selected]
    if (raw / "plan.json").exists():
        plan = status(raw)
        planned = [s["id"] for s in plan["items"]]
        if planning and not notes.get("candidates"):
            expected = planned
        if expected != planned:
            raise ValueError("Keep original shortlist IDs and order")
        from sources import route

        supplied = {s["id"] for s in specs if s.get("shopInput")}
        pending = {item["id"] for item in plan["items"] if item["status"] != "complete"}
        if not partial and (route(plan)["checkpointProtected"] or pending - supplied):
            raise ValueError(
                "Unfinished stages. Use --partial for a labeled interim report."
            )
    if m and set(expected) - {r["id"] for r in m["rows"]}:
        raise ValueError("Candidate not in input")
    if ids != [k for k in expected if k in ids] or (
        ids and not partial and ids != expected
    ):
        raise ValueError(
            "Missing or reordered candidates. Use --partial for incomplete evidence."
        )
    for pid in ids:
        stages(raw, pid)
    if any("sample" in s for s in specs) and not notes.get("replay"):
        raise ValueError("Subsampling requires an explicitly labeled replay")
    if not planning:
        if notes.get("replay"):
            notes["title"] = "离线回放 · " + notes["title"]
        if partial:
            notes["title"] = "阶段成果 · " + notes["title"]
        dest.mkdir(parents=True, mode=0o700)
        if m:
            write(dest / "搜索样本.json", m)
    from shopprism import report_input

    ps = [
        product(
            raw,
            dest,
            s,
            chr(65 + expected.index(s["id"])),
            partial,
            report_input(s, inputs, evidence, raw, m),
        )
        for s in specs
    ]
    issues = {p["code"]: p["issues"] for p in ps if p["issues"]}
    if not partial and issues:
        raise ValueError(
            f"Inspect issues before publication or use --partial: {issues}"
        )
    from fieldplan import ledger

    notes.pop("_fields", None)
    if planning or ps or notes.get("candidates"):
        notes["_partial"] = partial
        notes["_fields"] = ledger(raw, notes, m, ps, evidence)
        if planning:
            notes["_fields"]["reported"] = 0
            return notes["_fields"]
        if not partial and (
            notes["_fields"]["targets"]
            or (specs and notes["_fields"]["verified"] != len(specs))
        ):
            raise ValueError("Unverified representative fields. Use --partial.")
        write(dest / "补采清单.json", notes["_fields"])
    if evidence:
        write(dest / "来源核对.json", evidence)
    from board import dashboard

    workbook(dest / "调研底表.xlsx", m, ps, notes, evidence)
    if pdf:
        from report import render

        render(dest, notes, m, ps)
    gallery(dest, notes, m, ps)
    dashboard(dest, notes, m, ps, partial)
    if archive:
        with ZipFile(archive, "x", ZIP_DEFLATED, compresslevel=3) as z:
            for f in sorted(dest.rglob("*")):
                if f.is_file():
                    z.write(f, dest.name + "/" + f.relative_to(dest).as_posix())
    result = verify(dest, archive, notes, m, ps, pdf=pdf)
    if evidence:
        result["sources"] = evidence["summary"]
    result.update(issues=issues, partial=partial, folder=str(dest))
    if archive:
        result["archive"] = str(archive)
    return result


if __name__ == "__main__":
    import json

    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("raw", "analysis"):
        parser.add_argument(key, type=Path)
    parser.add_argument(
        "dest",
        type=Path,
        nargs="?",
        help="Standalone export to a new directory without filing",
    )
    parser.add_argument("--base", type=Path, help="Root for automatic filing")
    parser.add_argument("--platform", default="淘宝")
    parser.add_argument("--category")
    parser.add_argument(
        "--case-date", help="Keep the original YYYY-MM-DD project for a continuation"
    )
    parser.add_argument(
        "--partial", action="store_true", help="Explicitly label an incomplete report"
    )
    parser.add_argument(
        "--input",
        type=Path,
        action="append",
        default=[],
        help="Approved supplementary file, repeatable",
    )
    parser.add_argument("--image-root", type=Path, help="Root for indexed photos")
    parser.add_argument("--ledger-only", type=Path, metavar="FILE",
                        help="Write only a fresh V1.6 field ledger outside RUN")
    parser.add_argument("--pdf", action="store_true", help="Render prepared base PDF pages")
    parser.add_argument("--zip", action="store_true", help="Pack the evidence directory")
    a = parser.parse_args()
    from functools import partial as bind

    render_run = bind(build, inputs=a.input, image_root=a.image_root, pdf=a.pdf, pack=a.zip)
    if a.ledger_only:
        if any((a.dest, a.base, a.category, a.case_date, a.pdf, a.zip, a.partial)):
            parser.error("Use --ledger-only without report options")
        path = a.ledger_only
        if (a.raw.is_symlink() or a.analysis.is_symlink() or path.is_symlink()
                or path.exists() or path.resolve().is_relative_to(a.raw.resolve())):
            parser.error("Use original inputs and a new file outside RUN")
        doc = render_run(a.raw, a.analysis, None)
        write(path, doc)
        result = {k: doc[k] for k in ("planned", "covered", "verified", "targets", "protected")}
        result["ledger"] = str(path)
    elif a.dest:
        if a.base or a.category or a.case_date:
            parser.error("Use dest OR auto filing options")
        result = render_run(a.raw, a.analysis, a.dest, a.partial)
    else:
        result = publish(
            render_run,
            a.raw,
            a.analysis,
            a.base,
            a.platform,
            a.category,
            a.partial,
            a.case_date,
        )
    print(json.dumps(result, ensure_ascii=False, indent=2))
