"""Offline checks for the V2.0 analytical HTML and companion workbook."""

from operations import prepare20, CENTER
from launch import TOOLS, qualify
import base64
import json
import sys
from html.parser import HTMLParser
from pathlib import Path
from decision import deliverables, attach
from openpyxl import load_workbook
from insight_data import check, digest, read, prepare


class Document(HTMLParser):
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ("img", "iframe", "script", "link", "object", "embed", "base", "form", "video"):
            check(not set(a).intersection(("src", "href", "data", "action", "srcset")), "意外外部资源")
        if tag == "script" and a.get("id") == "archive":
            self.in_data = True

    def handle_data(self, txt):
        if getattr(self, "in_data", False):
            self.doc = json.loads(txt)
            self.in_data = False


def verify_tools(root, v2, tools):
    from zipfile import ZipFile
    from xml.etree import ElementTree as ET

    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    for i, name in enumerate(TOOLS + ([CENTER] if v2 else [])):
        if name not in tools:
            continue
        with ZipFile(root / name) as z:
            check(z.testzip() is None, name + " 压缩数据异常")
            check(
                not any("externalLink" in x or "vbaProject" in x for x in z.namelist()),
                "不应有外部链接或宏",
            )
            sheets = [
                ET.fromstring(z.read(x))
                for x in z.namelist()
                if x.startswith("xl/worksheets/sheet") and x.endswith(".xml")
            ]
            check(len(sheets) == ([4, 4, 3, 4, 16] if v2 else [1, 2, 2, 2])[i], name + " 页数有误")
            check(
                sum(len(list(s.iter(ns + "dataValidation"))) for s in sheets) >= 3, name + " 缺少输入校验"
            )
            check(sum(len(list(s.iter(ns + "f"))) for s in sheets) > 5, name + " 缺少公式")
            for sheet in sheets:
                check(not any(c.get("t") == "e" for c in sheet.iter(ns + "c")), name + " 公式错误")
                check(
                    not any("#REF!" in (f.text or "") for f in sheet.iter(ns + "f")), name + " 断开引用"
                )
            if i == 3:
                first = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
                check(
                    not any(
                        c.get("r") in {"I" + str(r) for r in range(8, 15)}
                        and (c.find(ns + "v") is not None or c.find(ns + "is") is not None)
                        for c in first.iter(ns + "c")
                    ),
                    "实际交付编号必须留空",
                )


def verify(root):
    from insights import HTML, BOOK, summary, additions

    stats = read(root / "核验.json")
    docs, tools = additions(stats)
    expected = [HTML, BOOK, *docs, *tools]
    if stats.get("roles") is True:
        from roles import NAMES, reports
        expected.extend(NAMES)
    check(set(expected) == set(stats["files"]), "交付文件清单错误")
    for name in expected:
        file = root / name
        check(
            file.is_file()
            and not file.is_symlink()
            and digest(file.read_bytes()) == stats["files"][name],
            name + " 摘要不符",
        )
    if tools:
        verify_tools(root, stats["version"] == "2.0", tools)
    parser = Document()
    parser.feed((root / HTML).read_text())
    d = parser.doc
    check(d["version"] in ("1.7", "1.8", "1.9", "2.0"), "报告版本不符")
    check(d.get("patch") in (None, "2.0.2", "2.0.3", "2.0.4", "2.0.5"), "未知修订号")
    for k, i in d["photos"].items():
        check(
            digest(base64.b64decode(i["src"].split(",", 1)[1], validate=True)) == i["sha"],
            k + " 图片不符",
        )
    tags = [r["tags"] for r in d["reviews"]]
    heights = {k: v["height"] for k, v in d["items"].items()}
    for k, it in d["items"].items():
        vals = [r for r in d["reviews"] if r["k"] == k]
        check(
            len(vals) == it["raw"]
            and all(r["n"] == n and r["key"] == f"{k}{n:03d}" for n, r in enumerate(vals, 1)),
            "评价编号或分母不符",
        )
    prepare(d, d["plan"])
    if d["version"] in ("1.8", "1.9", "2.0"):
        previous = json.dumps(d, ensure_ascii=False, sort_keys=True)
        attach(d)
        if stats["version"] == "1.9":
            qualify(d)
        if stats["version"] == "2.0":
            prepare20(d, historical="factDigest" not in d)
        check(json.dumps(d, ensure_ascii=False, sort_keys=True) == previous, "决策指标复算不一致")
        texts = deliverables(d)
        for name in docs:
            check((root / name).read_text() == texts[name], "执行文件与分析稿不一致")
    check(heights == {k: v["height"] for k, v in d["items"].items()}, "详情占比不符")
    check(tags == [r["tags"] for r in d["reviews"]], "主题不符")
    check(stats.get("roles") in (None, True, "integrated", "five") and
          stats.get("roles") == d.get("roles"), "岗位报告版式与清单不符")
    if stats.get("roles") in ("integrated", "five"):
        from insights import render_html
        check((root / HTML).read_text() == render_html(d), "统一报告与同批分析稿不符")
    elif stats.get("roles") is True:
        for name, content in reports(d).items():
            check((root / name).read_text(encoding="utf-8") == content, name + " 与同批分析稿不符")
    expected_stats = {**summary(d), "files": stats["files"]}
    pdf = root / "深度竞品分析.pdf"
    if "print" in stats:
        from io import BytesIO
        from pypdf import PdfReader
        check(pdf.is_file() and not pdf.is_symlink(), "打印件缺失或不是本地文件")
        content = pdf.read_bytes()
        check(content.startswith(b"%PDF-") and digest(content) == stats["print"].get("pdfSHA"), "PDF 摘要不符")
        pages = len(PdfReader(BytesIO(content)).pages)
        check(pages > 0, "PDF 无页面")
        expected_stats["print"] = dict(category=d["plan"]["category"], snapshot=d["snapshot"],
                                       htmlSHA=stats["files"][HTML], pages=pages, pdfSHA=digest(content))
    elif "factDigest" in d:
        check(not pdf.exists() and not pdf.is_symlink(), "未绑定打印件")
    check(expected_stats == stats, "统计或打印批次不一致")
    book = load_workbook(root / BOOK, read_only=True)
    try:
        if d["version"] in ("1.8", "1.9", "2.0"):
            check(
                len(book.sheetnames) == 27
                and [r[0] for r in list(book["评价二审"].values)[1:]]
                == [r["key"] for r in d["reviews"] if not r["exclude"]],
                "二审底表缺失",
            )
            check(
                [r[2] for r in list(book["标题用词"].values)[1:]]
                == [r[2] for r in d["metrics"]["terms"]],
                "标题计数有误",
            )
        for name, expected in [
            ("逐条评价", [r["key"] for r in d["reviews"]]),
            ("图片", list(d["photos"])),
            ("规格价格", list(d["skus"])),
            ("搜索", [r["n"] for r in d["cards"]]),
        ]:
            check([r[0] for r in list(book[name].values)[1:]] == expected, name + " 编号不符")
        for row, r in zip(list(book["逐条评价"].values)[1:], d["reviews"]):
            want = [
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
            check([v if v is not None else "" for v in row] == want, r["key"] + " 评价或主题与底表不一致")
        prices = list(book["规格价格"].values)[1:]
        check([r[4] for r in prices] == [s["amount"] for s in d["skus"].values()], "Excel 价格不符")
        if all("params" in it for it in d["items"].values()):
            check([r[6] or "" for r in prices] == [s["at"] or "" for s in d["skus"].values()],
                  "Excel 核价时间不符")
    finally:
        book.close()
    return stats


if __name__ == "__main__":
    print(json.dumps(verify(Path(sys.argv[1])), ensure_ascii=False))
