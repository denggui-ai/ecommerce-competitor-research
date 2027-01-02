"""Integrated readings of one checked analysis. Also verifies legacy split reports. No network or model calls."""

from collections import Counter
from decimal import Decimal
from html import escape
from pathlib import Path
from string import Template

from insight_data import REF, KINDS, check, check_refs, rows

NAMES = ("电商运营视角竞品调研报告.html", "视觉设计师视角竞品调研报告.html")
TEMPLATE = Path(__file__).resolve().parents[1] / "assets" / "roles.html"


def blank(plan):
    brands = plan["brands"]
    slots = sorted({ref[2:] for b in brands.values() for ref in b["main"]})
    return dict(products={k: ["", ""] for k in brands}, slots={s: "" for s in slots},
                selling=[], directions=[], cross=[], shots=[], terms=[], titleTake="", joint=[], scan=[])


def blank_briefing():
    return dict(
        cover="", lead="", caption="", facts="", handoff="",
        decision=[[name, "", ""] for name in ("机会", "风险", "投入条件")],
        priceTitle="", priceRows=[], priceRead="", priceEdge="", opsTake="",
        buyTitle="", buyLead="", choices=[], accept=[], buyOut="",
        copyTitle="", copyLead="", example="", variant="", exampleCheck="", copyRows=[], copyOut="",
        proofTitle="", proofImages=[], visualNote="",
    )


def check_briefing(p, evidence, usable):
    b = p.get("briefing")
    check(isinstance(b, dict), "五岗位报告需补写 briefing，请按 references/roles.md 在副本填稿")
    check(isinstance(p.get("headline"), str) and p["headline"].strip(), "缺少 headline")
    template = blank_briefing()
    for name, value in template.items():
        if isinstance(value, str):
            check(isinstance(b.get(name), str) and b[name].strip(), "请补充 briefing." + name)
    for name, width in (("decision", 3), ("choices", 3), ("accept", 4), ("copyRows", 4)):
        rows(b.get(name), width, "briefing." + name)
    check([r[0] for r in b["decision"]] == [r[0] for r in template["decision"]],
          "briefing.decision 请依次写机会、风险、投入条件")
    rows(b.get("proofImages"), 2, "briefing.proofImages", 0)
    for key, _ in b["proofImages"]:
        check(key in usable, "briefing.proofImages 需使用纳入的原图 " + key)
    check(not p["hero"] or p["hero"] in usable, "封面图不能使用排除项")
    check_refs([p["headline"], p["roles"], b], evidence)


def price_grid(d, table):
    """Read amounts from the same archive. Never subtract a search price from an option price."""
    p, skus = d["plan"], d["skus"]
    pairs = {frozenset((a, b)) for _, a, b, _, _ in p["pairs"] if skus[a]["basis"] == "选中价"}
    group = p["briefing"].get("priceRows")
    rows(group, 3, "briefing.priceRows", int(bool(pairs)))
    if not group:
        return '<p class="fine">缺少可比选中价，不计算差额。</p>'
    search = group[0][1].startswith("#")
    check(not search or len(group) >= 2, "briefing.priceRows 比较搜索展示与选中价时请列出基准和对照")
    first = group[0][2]
    headings = ["对照项", "搜索展示", "选中价", "较 " + first] if search else ["对照项", "左项", "右项", "右减左"]
    values = []
    for label, left, right in group:
        base = first if search else left
        check(all(k in skus and skus[k]["basis"] == "选中价" for k in (base, right)),
              "briefing.priceRows 需引用已核选中规格")
        if search:
            card = d["items"][skus[right]["k"]]["card"]
            check(card and left == "#" + str(card["n"]) and card["price"] is not None,
                  "briefing.priceRows 搜索卡与选中规格不匹配")
            amount = card["price"]
        else:
            amount = skus[left]["amount"]
        anchor = search and not values
        check(anchor or frozenset((base, right)) in pairs, "briefing.priceRows 请先在 pairs 说明对照条件")
        price = skus[right]["amount"]
        gap = Decimal(str(price)) - Decimal(str(skus[base]["amount"]))
        values.append([label, f"@{left} {amount:.2f}", f"@{right} {price:.2f}",
                       "基准" if anchor else f"{gap:+.2f}".replace("-", "−")])
    if not search:
        for column in (1, 2):
            brands = {skus[row[column]]["k"] for row in group}
            if len(brands) == 1:
                k = brands.pop()
                headings[column] = k + " · " + p["brands"][k]["name"]
    return table(headings, values)


def check_notes(plan):
    extra = plan.get("roles")
    check(isinstance(extra, dict), "岗位报告需要先补写 roles，见 references/roles.md。普通报告无需此参数")
    required = blank(plan)
    for field in ("products", "slots"):
        check(isinstance(extra.get(field), dict) and set(extra[field]) == set(required[field]),
              "roles." + field + " 与本批商品或主图图位不符")
    rows(list(extra["products"].values()), 2, "roles.products")
    check(all(isinstance(v, str) and v.strip() for v in extra["slots"].values()), "请补充同图位比较")
    for key, width in (("selling", 3), ("directions", 3), ("cross", 4), ("shots", 3)):
        rows(extra.get(key), width, "roles." + key)
    for key in ("shoot", "story", "actions"):
        check(plan[key], "岗位报告请补充 " + key + "，证据不足时说明待核条件")
    for b in plan["brands"].values():
        check(b["anchors"] or not any(v != "排除" for v in b["detail"].values()),
              b["name"] + " 请选择有代表性的详情图")


def money(value):
    return "未核" if value is None else f"¥{value:.2f}"


def reports(d):
    p = d["plan"]
    check_notes(p)
    check(p["voices"] or not any(not r["exclude"] for r in d["reviews"]),
          "有有效评价时请选取代表原话，核对规格与反馈")
    roles, brands = p["roles"], p["brands"]
    ids = sorted(brands)
    reviews = {r["key"]: r for r in d["reviews"] if not r["exclude"]}
    cards = {"#" + str(c["n"]): c for c in d["cards"]}
    skus, photos = d["skus"], d["photos"]
    selected = [s for s in skus.values() if s["basis"] == "选中价"]
    usable = {k: img for k, img in photos.items()
              if brands[k[0]]["detail"].get(k) != "排除"}
    evidence = dict(usable)
    evidence.update(reviews)
    evidence.update({k: s for k, s in skus.items() if s["basis"] != "排除"})
    evidence.update(cards)
    unified = d.get("roles") in ("integrated", "five")
    cited = {}
    pictures = set()

    def cite(key):
        check(key in evidence, f"岗位报告不可引用 @{key}")
        cited[key] = evidence[key]
        return f'<button class="ref" data-ref="{key}">{key}</button>'

    def prose(s):
        return REF.sub(lambda m: cite(m[1]), escape(str(s)))

    def para(s):
        return "<p>" + prose(s) + "</p>" if s else ""

    def table(labels, values, literal=()):
        entries = list(values)
        if not entries:
            return ""
        if isinstance(labels, str):
            labels = labels.split("|")
        head = "".join('<th scope="col">' + escape(x) + "</th>" for x in labels)
        # A price label or buyer's exact words can contain literal @ sequences.
        body = "".join("<tr>" + "".join("<td>" + (escape(str(v)) if i in literal else prose(v))
                       + "</td>" for i, v in enumerate(row)) + "</tr>" for row in entries)
        return ('<div class="scroll" tabindex="0"><table><thead><tr>' + head +
                "</tr></thead><tbody>" + body + "</tbody></table></div>")

    def gallery(title, cells):
        figures = []
        for k, key, note in cells:
            name = escape(k + "  " + brands[k]["name"])
            if key in usable:
                img = usable[key]
                if unified:
                    pic = (f'<button class="pic" data-img="{key}" aria-label="放大 {key}">'
                           f'<img data-src="{key}" alt="{key} {name}" width="{img["w"]}" height="{img["h"]}" loading="lazy"></button>')
                else:
                    pictures.add(key)
                    pic = (f'<button class="pic" data-ref="{key}" aria-label="放大 {key}">'
                       f'<img src="{escape(img["src"])}" alt="{key} {name}" loading="lazy"></button>')
            else:
                pic = '<p class="missing">该图位未归档</p>'
            figures.append(f'<figure>{pic}<figcaption><b>{name} · {key}</b>{para(note)}</figcaption></figure>')
        if not figures:
            return ""
        heading = "<h3>" + escape(title) + "</h3>" if title else ""
        return heading + '<div class="gallery">' + "".join(figures) + "</div>"

    def proof(key, row):
        if key in usable:
            check(row["src"].startswith(("data:image/png;base64,", "data:image/jpeg;base64,",
                                         "data:image/webp;base64,", "data:image/gif;base64,")), "非归档图片")
            # Reuse the visible original rather than embedding a second copy.
            if key in pictures:
                return ""
            return f'<img src="{escape(row["src"])}" alt="{key}">'
        if key in reviews:
            fields = [row["sku"] or "规格未记录", row["body"], row["more"]]
        elif key in skus:
            fields = [row["label"], row["basis"] + " · " + money(row["amount"]), row["note"], row["at"]]
        else:
            fields = [row["title"], row["shop"], row["tag"], money(row["price"]), row["pay"]]
        return "".join("<p>" + escape(str(v)) + "</p>" for v in fields if v)

    def page(title, lead, sections):
        nav, content = [], []
        for n, (heading, body) in enumerate(sections, 1):
            key = (("op" if title == NAMES[0] else "vi") if unified else "s") + str(n)
            nav.append(f'<a href="#{key}">{n:02} {heading}</a>')
            content.append(f'<section id="{key}"><h2>{n:02}　{heading}</h2>{body}</section>')
        if unified:
            view = "ops" if title == NAMES[0] else "visual"
            return (f'<article id="{view}" hidden><nav aria-label="{title[:4]}目录">' +
                    "".join(nav) + '</nav><div class="chapters">' + "".join(content) + '</div></article>')
        template = Template(TEMPLATE.read_text(encoding="utf-8"))
        context = escape(p["channel"] + "　·　" + p["period"])
        stats = (f'{len(cards)} 个搜索样本　/　{len(ids)} 款商品　/　{len(selected)} 组选中价　/　'
                 f'{len(reviews)} 条纳入评价（原始 {len(d["reviews"])} 条）')
        main = sum(img["kind"] == "主图" for img in usable.values())
        stats += f"　/　{main} 张主图　/　{len(usable)-main} 张纳入详情图"
        if d["checkpoint"].get("protected"):
            context = "阶段研究 · 采集暂停　/　" + context
        lead, limit = prose(lead), prose(p["limit"])
        refs = "".join(f'<template id="r{key}">{proof(key, row)}</template>'
                       for key, row in cited.items())
        cited.clear()
        html = template.substitute(title=title[:-5], category=escape(p["category"]),
                                   context=context, stats=stats, lead=lead, limit=limit,
                                   nav="".join(nav), body="".join(content), refs=refs)
        return html.replace("\r\n", "\n").replace("\r", "\n")

    def card(k):
        row = d["items"][k]["card"]
        return (f'@#{row["n"]} · {money(row["price"])}' if row else "未关联搜索卡")

    def quote_rows():
        for scene, key, text in p["voices"]:
            yield scene, "@" + key, reviews[key]["sku"] or "未记录", text

    def match_rows():
        for label, left, right, kind, note in p["pairs"]:
            a, b = skus[left], skus[right]
            gap = Decimal(str(b["amount"])) - Decimal(str(a["amount"]))
            yield (label, kind + " · " + a["basis"], "@" + left + " " + money(a["amount"]),
                   "@" + right + " " + money(b["amount"]), f"{gap:+.2f}", note)

    counts = Counter(r["k"] for r in reviews.values())
    themes = [[t, *(sum(t in r["tags"] and r["k"] == k for r in reviews.values()) for k in ids)]
              for t in p["themes"]]
    bands = Counter(c["band"] or "未分组" for c in cards.values())
    ordered = list(dict.fromkeys([*d["bands"], *bands]))
    names = [k + " " + brands[k]["name"] for k in ids]
    market_chart = joint = scan = comparison = ""
    if d.get("roles") == "five":
        check_briefing(p, evidence, usable)
        b = p["briefing"]
        comparison = ('<div class="parallel"><div><h3>' + prose(b["priceTitle"]) +
                      '</h3><small>单位为元　·　当时页面价格，未结算</small>' + price_grid(d, table) +
                      '</div><div>' + para(b["priceRead"]) + para(b["priceEdge"]) + '</div></div>')
    if unified:
        market_chart, joint = research(d, prose)
        matrix = roles.get("scan", [])
        rows(matrix, len(ids) + 1, "roles.scan", int(any(k.endswith("-M01") for k in usable)))
        scan = para(p["mainNote"]) + table(["观察项"] + names, matrix)
    ops = page(NAMES[0], p["hypothesis"], [
        ("经营判断与成立条件", table("要做的决定|判断与依据", p["decisions"]) +
         table("方向|适用人群|产品与价格参照|投入重点|改选条件", p["strategies"])),
        ("搜索供给与竞争位置", market_chart + para(p["market"]) +
         ("" if market_chart else table("搜索价格带|样本数|占搜索样本", [(b, bands[b], f"{bands[b]/len(cards):.1%}") for b in ordered if bands[b]], literal=(0,))) +
         table("竞品|搜索展示价|购买任务|对标用途|说服路径与局限",
               [(name, card(k), brands[k]["segment"], brands[k]["role"], roles["products"][k][0])
                for k, name in zip(ids, names)]) + para(p["comparison"])),
        ("产品差异与 SKU 价格梯度", comparison + table(["对照维度"] + names,
         [[axis] + [brands[k]["features"][i] for k in ids] for i, axis in enumerate(p["axes"])]) +
         para(p["priceNote"]) + table("商品|编号|选中规格|当时选中价",
         [(brands[s["k"]]["name"], "@" + s["key"], s["label"], money(s["amount"])) for s in selected], literal=(2,)) +
         ("" if selected else para("本批没有已核选中价。不能从搜索价推定可买到的配置。")) +
         table("比较任务|口径|左项|右项|右减左（元）|改变了什么", match_rows())),
        ("购买动机与顾虑", joint + para(p["reviewNote"]) +
         table(["主题（可重叠）"] + [f"{k} · {counts[k]} 条" for k in ids] + ["合计"],
               [r + [sum(r[1:])] for r in themes]) +
         table("场景|评价|买家规格|原话摘录", quote_rows(), literal=(2, 3)) +
         table("可能的需求|期望|证据|验证方法", p["needs"])),
        ("逐款对标与风险", table("商品|值得对标|事实与反馈|限制和反例|如何验证",
          [[k + " " + brands[k]["name"]] + [brands[k][f] for f in ("focus", "proof", "counter", "action")]
           for k in ids])),
        ("主推卖点与页面策略", table("优先级与卖点|依据与表达|上线前要核实", roles["selling"]) +
         table("环节|顾虑|证据|页面应回答什么", p["journey"]) +
         table("顺序|机会|需求证据|已有表达|投入与价值|何时放弃", p["opportunities"])),
        ("交给设计、文案与采购", table("负责人|任务|要交付什么|判断标准", p["actions"]) +
         para("页面内容只能说明商家的表达意图。成交效果、售价、利润和备货量还需要自家测试、成本及经营数据。"))
    ])
    pictures.clear()
    slots = sorted(roles["slots"], key=lambda slot: int(slot[1:]))

    def strip(slot):
        return gallery("" if slot == "M01" else slot,
                       [(k, k + "-" + slot, brands[k]["main"].get(k + "-" + slot, "")) for k in ids]) + \
               para(roles["slots"][slot])

    detail, heights, openings = [], [], []
    for k, name in zip(ids, names):
        b = brands[k]
        keys = sorted((ref for ref in b["detail"] if ref in usable), key=lambda ref: int(ref[3:]))
        height = d["items"][k]["height"]
        heights.append([name, len(keys)] + [str(height[x]) + "%" if height else "—" for x in KINDS[:-1]])
        if keys:
            openings.append((k, keys[0], b["detail"][keys[0]]))
        anchors = [(k, ref, b["detail"][ref]) for ref in dict.fromkeys(b["anchors"]) if ref not in keys[:1]]
        detail.append("<h3>" + escape(name) + "</h3>" + para(b["path"]) +
                      gallery("关键详情", anchors))
    visual = page(NAMES[1], p["mainNote"], [
        ("首图横向比较", (strip("M01") if "M01" in slots else para("没有归档首图，不用后续图位代替。")) +
         scan + para("点击图片查看原图。缩略识别与构图属于视觉判断，不能据此推定点击率。")),
        ("同一图位怎么讲卖点", "".join(strip(s) for s in slots if s != "M01") or
         para("本批缺少后续图位，无法比较第二张及以后的表达。")),
        ("逐款连读主图", table("商品|主图信息顺序、节奏与取舍",
                        [(name, roles["products"][k][1]) for k, name in zip(ids, names)])),
        ("详情如何开场与分配篇幅", gallery("首张纳入的详情图，实际手机首屏可能不同", openings) +
         para(p["detailNote"]) + table("商品|纳入图数|场景|体验|证明|选购", heights) +
         para("按图片等宽展示高度和主要任务归类，不代表实际停留时间。")),
        ("逐款看叙事与证明", "".join(detail)),
        ("买家问题与画面证据", table("使用问题|评价与条件|竞品如何回答|还缺什么、如何拍", roles["cross"])),
        ("视觉方向", table("方向|构图、用色与光线|依据与适用条件", roles["directions"])),
        ("摄影清单", table("镜头|拍法与道具|证据、样品与验收", roles["shots"])),
        ("我方主图建议", table("图位与任务|建议画面|必须讲清的条件", p["shoot"])),
        ("我方详情叙事", table("买家问题|建议画面|需要的证据", p["story"]) +
          para("以上拍摄方案需核实自家样品、规格和素材授权。示意图无法代替产品测试。"))
    ])
    if unified:
        return '<div id="reading"><noscript>请在启用 JavaScript 的浏览器中打开这份离线报告。</noscript>' + ops + visual + '</div>'
    return dict(zip(NAMES, (ops, visual)))


def research(d, prose):
    """Count on this snapshot. Every clickable number carries the actual matching IDs."""
    plan = d["plan"]
    r = plan["roles"]
    cards = d["cards"]
    reviews = [x for x in d["reviews"] if not x["exclude"]]
    market = overlap = ""

    def count(found, caption):
        if not found:
            return '<span class="zero">0</span>'
        ids = " ".join(x["key"] if "key" in x else "#" + str(x["n"]) for x in found)
        return (f'<button data-sample="{ids}" aria-label="{escape(caption)} · {len(found)} 条">'
                f'{len(found)}</button>')

    if any((x["title"] or "").strip() for x in cards):
        terms = r.get("terms")
        check(isinstance(terms, list) and terms and
              all(isinstance(t, str) and t.strip() == t and t for t in terms) and
              len(set(t.casefold() for t in terms)) == len(terms),
              "请按本品类补充 roles.terms 不重复的搜索标题原词，见 references/roles.md")
        check(isinstance(r.get("titleTake"), str) and r["titleTake"].strip(),
              "请补充 roles.titleTake，说明标题竞争、可买配置与局限")
        by_band = {b: [] for b in d["bands"]}
        for x in cards:
            by_band.setdefault(x["band"] or "未分组", []).append(x)
        pair = len(terms) > 1
        headings = ["展示价（元）", "搜索卡"] + ([f"{terms[0]} ＋ {terms[1]}"] if pair else []) + terms
        market = ('<div class="scroll" tabindex="0"><table class="supply"><thead><tr>' +
                  ''.join('<th scope="col">' + escape(x) + '</th>' for x in headings) +
                  '</tr></thead><tbody>')
        for band, group in by_band.items():
            if not group:
                continue
            def hits(words):
                return [x for x in group if all(t.casefold() in (x["title"] or "").casefold() for t in words)]
            pct = 100 * len(group) / len(cards)
            market += (f'<tr><td>{escape(band)}</td><td>{count(group, band)}'
                       f'<meter min="0" max="100" value="{pct:.2f}"></meter> {pct:.1f}%</td>')
            if pair:
                market += '<td>' + count(hits(terms[:2]), band + ' · ' + headings[2]) + '</td>'
            for t in terms:
                market += '<td>' + count(hits([t]), band + ' · ' + t) + '</td>'
            market += '</tr>'
        market += ('</tbody></table></div><p class="fine">横滑查看各卖点，点数字查搜索卡。按标题包含原词计数，不区分大小写。'
                   '同一卡可命中多列，展示价不代表具体配置成交价。</p>'
                   '<p class="take">' + prose(r["titleTake"]) + '</p>')
    else:
        market = '<p class="fine">本批缺少可比搜索标题，不能判断各价位的卖点分布。</p>'

    if reviews and len(plan["themes"]) >= 2:
        pairs = r.get("joint", [])
        rows(pairs, 3, "roles.joint（主题一、主题二、判断与适用范围，见 references/roles.md）")
        for left, right, note in pairs:
            check(left != right and {left, right} <= plan["themes"].keys(), "roles.joint 需引用两个不同的本批主题")
            a = [x for x in reviews if left in x["tags"]]
            b = [x for x in reviews if right in x["tags"]]
            both = [x for x in a if right in x["tags"]]
            overlap += ('<div class="overlap"><div>' + count(a, left) + escape(left) + '</div><div>' +
                        count(b, right) + escape(right) + '</div><div>' + count(both, left + '与' + right) +
                        '同条提及</div><p>' + prose(note) + '</p></div>')
        overlap += (f'<p class="fine">按 {len(reviews)} 条纳入评价计算，正文与追评合并为一条。'
                    '点数字看原话。共同提及不等于同时购买的理由，未提及也不能推定没有需求。</p>')
    else:
        overlap = '<p class="fine">本批有效评价或可对照主题不足，不做需求交叉推断。</p>'
    return market, overlap
