"""Evidence-linked Chinese PDFs, with embedded CJK fonts and local previews."""

from io import BytesIO
import os
from pathlib import Path
from PIL import Image
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader

INK = "#133441"
MUTED = "#476371"
TEAL = "#00766D"
GOLD = "#AE4D26"
LIGHT = "#E4F1ED"


def fonts():
    for name, weight in [("R", "Light"), ("B", "Medium")]:
        override = os.getenv("RESEARCH_FONT")
        path = Path(override or f"/System/Library/Fonts/STHeiti {weight}.ttc")
        if not path.exists():
            raise ValueError("Set RESEARCH_FONT to a Simplified Chinese TrueType file")
        pdfmetrics.registerFont(
            TTFont(name, str(path), subfontIndex=0 if override else 1)
        )


class Report:
    def __init__(self, folder, kind, title, date):
        self.folder = folder
        self.kind = kind
        self.title = title
        self.date = date
        self.c = Canvas(
            str(folder / (kind + ".pdf")), pagesize=(600, 842), pageCompression=1
        )
        self.c.setTitle(title + " · " + kind)
        self.c.setAuthor("电商调研")
        self.n = 0

    def box(self, x, y, w, h, color, r=0):
        self.c.setFillColor(HexColor(color))
        self.c.roundRect(x, 842 - y - h, w, h, r, stroke=0, fill=1)

    def label(self, x, y, s, size=11, color=INK, font="R", maxw=None):
        s = str(s)
        if maxw:
            while size > 8 and pdfmetrics.stringWidth(s, font, size) > maxw:
                size -= 0.5
            if pdfmetrics.stringWidth(s, font, size) > maxw:
                raise ValueError("Shorten label " + s[:30])
        self.c.setFont(font, size)
        self.c.setFillColor(HexColor(color))
        self.c.drawString(x, 842 - y, s)

    def start(self, subtitle):
        if self.n:
            self.c.showPage()
        self.n += 1
        self.box(0, 0, 600, 6, TEAL)
        self.label(40, 39, self.kind + "    /    " + self.title, 10, TEAL, "B", 355)
        self.label(413, 39, self.date, 10, MUTED, "R", 145)
        self.label(40, 86, subtitle, 25, INK, "B", 520)
        self.box(40, 796, 520, 1, "#C5DAD6")
        self.label(
            40,
            817,
            "调研记录    /    商品与价格随页面变化，结论仅适用于所列样本",
            9,
            MUTED,
        )
        self.label(532, 817, f"{self.n:02d}", 11, TEAL, "B")
        self.y = 117

    def prose(self, text):
        for para in text.splitlines():
            row = ""
            for ch in para:
                if (
                    pdfmetrics.stringWidth(row + ch, "R", 11.5) > 512
                    and ch not in "，。？！、》）”"
                ):
                    self.label(42, self.y, row, 11.5)
                    self.y += 19
                    row = ""
                row += ch
            if row:
                self.label(42, self.y, row, 11.5)
                self.y += 19

    def sections(self, sections):
        for h, t in sections:
            self.box(40, self.y - 12, 4, 14, TEAL)
            self.label(53, self.y, h, 14, TEAL, "B", 507)
            self.y += 25
            self.prose(t)
            self.y += 20
            if self.y > 813:
                raise ValueError("Page overflow, split analysis at " + h)

    def photos(self, pairs):
        if not pairs:
            return
        width = 520 / len(pairs)
        for i, (p, a) in enumerate(pairs):
            x = 40 + i * width
            with Image.open(self.folder / p["dir"] / a["file"]) as im:
                im.thumbnail((540, 560))
                buf = BytesIO()
                im.convert("RGB").save(buf, "JPEG", quality=90)
            self.box(x, self.y, width - 6, 111, "#F4F6F5", 4)
            self.c.drawImage(
                ImageReader(buf),
                x + 2,
                842 - self.y - 109,
                width - 10,
                107,
                preserveAspectRatio=True,
                anchor="c",
            )
            self.label(
                x, self.y + 126, a["key"] + "  " + p["alias"], 9, MUTED, "R", width - 7
            )
        self.y += 160

    def stats(self, pairs):
        w = 520 / len(pairs)
        for i, (label, value) in enumerate(pairs):
            x = 40 + i * w
            self.box(x, self.y, w - 5, 65, LIGHT, 6)
            self.label(x + 10, self.y + 20, label, 10, MUTED, "R", w - 23)
            self.label(x + 10, self.y + 49, value, 20, TEAL, "B", w - 23)
        self.y += 91

    def bars(self, m):
        self.label(40, self.y, "按搜索展示价分组   /   元", 12, INK, "B")
        self.y += 27
        for k, v in m["bands"].items():
            self.label(40, self.y, k, 10, MUTED, "R", 119)
            self.box(167, self.y - 9, 321, 10, LIGHT, 3)
            if v:
                self.box(
                    167, self.y - 9, 321 * v / max(m["bands"].values()), 10, TEAL, 2
                )
            self.label(503, self.y, f"{v} 款", 10, INK, "B")
            self.y += 24
        self.y += 15

    def save(self):
        self.c.save()


def render(dest, notes, m, ps):
    fonts()
    if m:
        r = Report(dest, "市场调研", notes["title"], m["at"])
        for n, page in enumerate(notes["market"]):
            r.start(page["title"])
            if n == 0:
                r.stats(
                    [
                        ("去重商品", len(m["rows"])),
                        ("店铺", m["shops"]),
                        ("付款标签", m["paid"]),
                        (
                            "中位价 / 元",
                            m["median"] if m["median"] is not None else "待核",
                        ),
                    ]
                )
                r.bars(m)
            r.sections(page["sections"])
        r.save()
    if ps:
        times = {p[k] for p in ps for k in ("at", "assistAt", "review_at") if p.get(k)}
        dates = sorted({stamp[:10] for stamp in times})
        r = Report(
            dest,
            "深度竞品",
            notes["title"],
            " 至 ".join(dict.fromkeys([dates[0], dates[-1]]))
            if len(times) > 1
            else ps[0]["at"],
        )
        for n, page in enumerate(notes["deep"]):
            r.start(page["title"])
            if n == 0:
                r.photos([(p, p["assets"][0]) for p in ps[:5] if p["assets"]])
                r.stats(
                    [
                        ("竞品", len(ps)),
                        ("评价记录", sum(len(p["reviews"]) for p in ps)),
                        ("纳入分析", sum(p["usable"] for p in ps)),
                        ("含追评", sum(p["follow"] for p in ps)),
                    ]
                )
            r.sections(page["sections"])
            if n == 0:
                for p in ps:
                    r.start(p["code"] + "    /    " + p["alias"])
                    r.label(
                        40, 118, p["role"] + "    ·    " + p["id"], 11, MUTED, "R", 515
                    )
                    r.y = 136
                    r.photos([(p, a) for a in p["assets"] if a["kind"] == "主图"][:5])
                    r.label(
                        40,
                        r.y,
                        "样本 "
                        + str(len(p["reviews"]))
                        + " 条    /    纳入 "
                        + str(p["usable"])
                        + " 条    /    追评 "
                        + str(p["follow"])
                        + " 条    /    "
                        + (
                            "存在缺口，见底表"
                            if p["issues"]
                            else "图文原件见离线素材库"
                        ),
                        10,
                        GOLD,
                        "B",
                        515,
                    )
                    r.y += 34
                    r.sections(p["sections"])
        r.save()
