"""V1.8 decision analysis. All input is a local snapshot plus an authored plan."""

from collections import Counter
import re
from insight_data import check, rows, REF

OUTPUTS = ["新品开发需求书.md", "SKU及定价策略.md", "视觉设计Brief.md", "产品测试及验收.md"]
FIELDS = {
    "market": ["判断项", "证据与局限", "对进入决策的影响"],
    "users": ["场景", "要完成的任务", "顾虑或动机", "证据与待验假设"],
    "parts": ["部件", "结构与证据", "需测参数", "开发约束", "验收办法"],
    "merch": ["定位", "参照规格", "陈列与测试价格", "限制与切换条件"],
    "checks": ["项目", "对照与条件", "记录指标", "通过或暂停条件"],
    "looks": ["商品", "主体与视觉层次", "色彩与文案", "利益点与可信度", "缩略图风险", "下一版对照"],
    "fit": ["需求", "统计主题", "重要性", "竞品满足度", "优先级", "代价与判断依据"],
    "signals": ["线索", "定义", "评价编号"],
    "segments": ["细分任务", "商品编号"],
    "nodes": ["详情图", "信息主题"],
    "experiments": ["实验", "控制条件", "主要指标", "决策与保护条件"],
}


def draft(p):
    return dict(
        entry={k: "" for k in ["建议", "主攻", "测价", "优势", "风险", "下一步"]},
        direct=[],
        segments={},
        market=[],
        users=[],
        parts=[],
        fit=[],
        terms={},
        merch=[],
        looks={k: [] for k in p["brands"]},
        nodes={},
        checks=[],
        experiments=[],
        signals={},
        recall={},
        dismissed={},
        audited={},
        title="",
        searchNote="",
    )


REPURCHASE_TERMS = (
    "推荐", "強推", "强推", "安利", "值得购买", "值得选购", "回购", "复购", "又买", "再买",
    "再次购买", "再次下单", "再次入手", "还会买", "买的第二个", "再购", "再拍", "再入",
)
FOLLOW_UP = ("建议每家", "建议大家", "建议入手", "建议购买", "建议买", "建议每户", "之前买过",
             "以前买过", "上次买", "再下单", "二次购买", "又下单", "值得入手")
TRADITIONAL = str.maketrans("薦購買復選個還會強單議過戶", "荐购买复选个还会强单议过户")


def repurchase_topic(name):
    return any(x in name.translate(TRADITIONAL) for x in ("复购", "回购", "再购", "推荐"))


def recall(d):
    plan = d["plan"]
    cfg = plan.get("decision", {})
    result = {}
    for theme, terms in cfg.get("recall", {}).items():
        check(
            theme in plan["themes"]
            and isinstance(terms, list)
            and terms
            and all(isinstance(t, str) and t.strip() for t in terms),
            "复核主题或词表无效",
        )
        expanded = d.get("patch") in ("2.0.2", "2.0.3", "2.0.4", "2.0.5") and repurchase_topic(theme)
        if expanded:
            if d.get("patch") in ("2.0.3", "2.0.4", "2.0.5"):
                terms = [*terms, *FOLLOW_UP]
            terms = list(dict.fromkeys(t.translate(TRADITIONAL) for t in [*terms, *REPURCHASE_TERMS]))
        for r in d["reviews"]:
            if r["exclude"] or theme in r["tags"]:
                continue
            content = (r["body"] + " " + r["more"]).casefold()
            if expanded:
                content = re.sub(r"\s+", "", content.translate(TRADITIONAL))
            hits = [t for t in terms if (re.sub(r"\s+", "", t) if expanded else t).casefold() in content]
            if expanded:
                hits.extend(re.findall(r"第[二三四五六七八九十两2-9]+[个件只把次]", content))
            if hits:
                result.setdefault(theme, {})[r["key"]] = hits
    return result


def attach(d):
    p = d["plan"]
    q = p.get("decision")
    check(isinstance(q, dict), "需要 V1.8 决策稿，请先 init 或 upgrade")
    keys = list(d["items"])
    check(list(p["brands"]) == keys, "请保留商品顺序，与需求矩阵各列一致")

    def label(s):
        return isinstance(s, str) and bool(s.strip())

    def subset(group):
        return (
            isinstance(group, list)
            and group
            and len(set(group)) == len(group)
            and set(group) <= set(keys)
        )

    check(
        set(q["entry"]) == set(draft(p)["entry"]) and all(map(label, q["entry"].values())),
        "决策首页字段不全",
    )
    check(label(q["title"]) and label(q["searchNote"]), "补充候选标题和搜索建议")
    check(subset(q["direct"]), "直接竞品编号有误")
    check(
        q["segments"]
        and all(label(t) and subset(g) for t, g in q["segments"].items())
        and {k for g in q["segments"].values() for k in g} == set(keys),
        "细分任务未覆盖全部商品",
    )
    for k in ("market", "users", "parts", "fit", "merch", "checks", "experiments"):
        rows(q[k], len(FIELDS[k]) + (len(keys) if k == "fit" else 0), k)
    check(
        len(q["market"]) >= 4 and len(q["parts"]) >= 3 and len(q["checks"]) >= 3,
        "市场、工程与验收展开不足",
    )
    check(set(q["looks"]) == set(keys), "缺首图分析")
    for k, v in q["looks"].items():
        rows([v], 5, k + " 视觉诊断")
    for row in q["merch"]:
        check(
            row[1] == "待核" or (row[1] in d["skus"] and d["skus"][row[1]]["amount"] is not None),
            "报价参照无效",
        )
    for row in q["fit"]:
        check(row[1] in p["themes"] or row[1] == "待核", "需求统计需有效主题")
        check(
            row[2] in ("高", "低", "待核")
            and row[3] in ("高", "低", "待核")
            and row[4] in ("P0", "P1", "P2"),
            "优先级或象限异常",
        )
        for k, cell in zip(keys, row[6:]):
            ids = REF.findall(cell)
            check(
                (
                    all(x.startswith(k) for x in ids)
                    if ids
                    else any(s in cell for s in ("待核", "不适用", "未核"))
                ),
                "满足度须引用本款证据或标明待核 " + k + " " + row[0],
            )
    ok = {r["key"]: r for r in d["reviews"] if not r["exclude"]}
    check(
        set(q["audited"]) == {i for i, r in ok.items() if not r["tags"]}
        and all(map(label, q["audited"].values())),
        "二次复核未归类评价清单与实际不符",
    )
    flags = recall(d)
    ignored = q.get("dismissed", {})
    check(not ok or q.get("recall"), "请为关键主题设置二审词表")
    check(
        {k: set(v) for k, v in flags.items()} == {k: set(v) for k, v in ignored.items()}
        and all(label(reason) for v in ignored.values() for reason in v.values()),
        "关键词复核有未处理或过期行，请运行 audit",
    )
    signals = {k: [] for k in ok}
    for name, (rule, ids) in q["signals"].items():
        check(
            label(name)
            and label(rule)
            and isinstance(ids, list)
            and not (set(ids) - set(ok))
            and len(ids) == len(set(ids)),
            "场景或动机线索编号异常",
        )
        for key in ids:
            signals[key].append(name)
    for r in d["reviews"]:
        key = r["key"]
        r["signals"] = signals.get(key, [])
        r["audit"] = q["audited"].get(key, "")
        r["dismissed"] = [
            " · ".join([theme, reasons[key]]) for theme, reasons in ignored.items() if key in reasons
        ]
        # Preserve month-only records without assigning a year.
        year = re.match(r"^(20[0-9]{2})[年/.-]", r["date"])
        r["year"] = year[1] if year else "年份未标"
    check(
        all(
            i in d["photos"] and "-D" in i and p["brands"][i[0]]["detail"][i] != "排除" and label(v)
            for i, v in q["nodes"].items()
        ),
        "专题图号错误或指向排除项",
    )
    for k in keys:
        weights = {
            i: ph["h"] / ph["w"]
            for i, ph in d["photos"].items()
            if ph["k"] == k and ph["kind"] == "详情" and p["brands"][k]["detail"][i] != "排除"
        }
        if weights:
            check(any(i in q["nodes"] for i in weights), "缺专题节点 " + k)
        total = sum(weights.values())
        pos = 0
        for i, w in weights.items():
            d["photos"][i]["start"] = round(100 * pos / total, 3)
            d["photos"][i]["span"] = round(100 * w / total, 3)
            pos += w
    check(
        q["terms"]
        and all(
            label(group) and isinstance(v, list) and v and all(label(t) for t in v)
            for group, v in q["terms"].items()
        ),
        "请指定候选词组",
    )
    terms = []
    for group, words in q["terms"].items():
        for term in words:
            hits = [x["n"] for x in d["cards"] if term.casefold() in (x["title"] or "").casefold()]
            terms.append([group, term, len(hits), hits])
    stores = Counter(c["shop"] for c in d["cards"] if c["shop"])
    d["metrics"] = dict(
        terms=terms,
        unassigned=len(q["audited"]),
        signals=sum(bool(r["signals"]) for r in ok.values()),
        mainScope=len([r for r in ok.values() if r["k"] in q["direct"]]),
        stores=len(stores),
        topStore=max(stores.values(), default=0),
    )
    d["version"] = "1.8"
    return d


def node_rows(d):
    q = d["plan"]["decision"]
    return [
        [i, q["nodes"][i], d["photos"][i]["start"], d["photos"][i]["span"]]
        for i in d["photos"]
        if i in q["nodes"]
    ]


def sheets(tab, d):
    p = d["plan"]
    q = p["decision"]
    keys = p["brands"]
    for k, name in [
        ("market", "进入判断"),
        ("users", "用户任务"),
        ("parts", "产品工程"),
        ("fit", "需求满足度"),
        ("looks", "视觉诊断"),
        ("merch", "SKU策略"),
        ("checks", "验收清单"),
        ("experiments", "实验设计"),
    ]:
        fields = FIELDS[k] + ([i + " " + b["name"] for i, b in keys.items()] if k == "fit" else [])
        data = q[k] if k != "looks" else [[i, *v] for i, v in q["looks"].items()]
        tab(name, "|".join(fields), [22] + [36] * (len(fields) - 1), data)
    tab(
        "标题用词",
        "词组|原词|出现商品数|搜索位次",
        [18, 20, 16, 90],
        ([g, t, n, " ".join(map(str, ids))] for g, t, n, ids in d["metrics"]["terms"]),
    )
    tab("图文位置", "图号|专题|起始百分比|等宽长度百分比", [16, 34, 22, 22], node_rows(d))
    tab(
        "评价二审",
        "编号|年份|纳入主题|线索|未分类原因|追评|关键词未采纳依据",
        [12, 17, 45, 35, 45, 56, 58],
        (
            [
                r["key"],
                r["year"],
                "、".join(r["tags"]),
                "、".join(r["signals"]),
                r["audit"],
                r["more"],
                " / ".join(r["dismissed"]),
            ]
            for r in d["reviews"]
            if not r["exclude"]
        ),
    )
    tab(
        "场景线索",
        "线索|定义|条数|评价编号",
        [21, 64, 12, 55],
        ([k, v[0], len(v[1]), " ".join(v[1])] for k, v in q["signals"].items()),
    )
    tab(
        "投放素材",
        "类型|位置|内容|限制",
        [16, 22, 56, 58],
        ([n, *r] for n, f in [("主图", "shoot"), ("详情", "story")] for r in p[f]),
    )


def deliverables(d):
    p = d["plan"]
    q = p["decision"]
    e = q["entry"]

    def clean(s):
        return re.sub(r"([\\|<>*_\[\]\x60#])", r"\\\1", str(s)).replace("\n", " ")

    def table(title, heads, values):
        def line(row):
            return "| " + " | ".join(map(clean, row)) + " |\n"

        return (
            "\n## "
            + title
            + "\n\n"
            + line(heads)
            + line(["---"] * len(heads))
            + "".join(line(v) for v in values)
            + "\n"
        )

    def section(k, title):
        return table(title, FIELDS[k], q[k])

    def head(i):
        return (
            "# "
            + clean(p["category"])
            + " · "
            + OUTPUTS[i][:-3]
            + "\n\nV"
            + (d.get("patch", "2.0.1") if "factDigest" in d and d["version"] == "2.0" else d["version"])
            + "　"
            + clean(p["period"])
            + "　内部研究建议，未进行实物或投放验证。\n\n"
            + clean(p["hypothesis"])
            + "\n\n"
            + clean(p["limit"])
            + "\n"
        )

    def plain(k):
        return clean(e[k])

    def footer(keys):
        refs = []
        for key in dict.fromkeys(REF.findall(keys)):
            if key in d["skus"]:
                s = d["skus"][key]
                value = (
                    s["label"]
                    + " · "
                    + s["basis"]
                    + " "
                    + (format(s["amount"], ".2f") + " 元" if s["amount"] is not None else "待核")
                )
            elif key in d["photos"]:
                b = p["brands"][key[0]]
                value = b["name"] + " · " + (b["main"].get(key) or b["detail"].get(key))
            elif key.startswith("#"):
                value = "搜索位次 " + key[1:]
            else:
                value = p["brands"][key[0]]["name"] + " · 见 HTML 评价原文"
            refs.append([key, value])
        return table("证据索引", ["编号", "说明"], refs) if refs else ""

    doc0 = (
        head(0)
        + "\n**主攻方向**　"
        + plain("主攻")
        + "\n\n**风险**　"
        + plain("风险")
        + "\n\n**试价依据**　"
        + plain("测价")
        + "\n\n**采购上限**　待填。实收减去非采购费用、开模分摊、获客费和目标每单贡献后反推。实物与报价未通过前暂不批量。\n"
        + section("users", "使用任务")
        + section("parts", "结构与规格")
        + table("开发顺序", ["顺序", "机会", "证据", "竞品", "代价", "停止条件"], p["opportunities"])
        + section("checks", "验收")
    )
    doc1 = (
        head(1)
        + "\n候选标题　"
        + clean(q["title"])
        + "\n\n"
        + clean(q["searchNote"])
        + "\n"
        + table(
            "方案与参照",
            ["定位", "编号", "配置", "口径与金额", "陈列与试价", "调整条件"],
            [
                [
                    role,
                    k,
                    d["skus"][k]["label"] if k in d["skus"] else "待核",
                    d["skus"][k]["basis"] + " " + format(d["skus"][k]["amount"], ".2f") + " 元"
                    if k in d["skus"]
                    else "待核",
                    a,
                    b,
                ]
                for role, k, a, b in q["merch"]
            ],
        )
        + section("experiments", "投放与止损")
        + "\n每单贡献 = 实收 − 各项变动费用 − 开模费分摊 − 获客费。在 HTML 的经营试算中输入自有报价。\n"
    )
    doc2 = (
        head(2)
        + "\n**创意起点**　"
        + plain("优势")
        + "\n\n"
        + clean(p["mainNote"])
        + "\n"
        + table("首图诊断", FIELDS["looks"], [[k, *v] for k, v in q["looks"].items()])
        + table("主图分镜", ["图位", "画面", "拍摄要求"], p["shoot"])
        + table("详情脚本", ["任务", "画面", "验收"], p["story"])
        + "\n使用自有或授权素材。平台表现需另行测试。\n"
    )
    doc3 = (
        head(3)
        + section("checks", "样品标准")
        + section("experiments", "上市前实验")
        + table("分工", ["责任", "任务", "交付", "决定条件"], p["actions"])
        + table(
            "样品记录单",
            ["测试项目", "批次 / 样品", "实测与证据", "负责人 / 日期", "结论"],
            [[x[0], "待填", "待测", "待填", "待评审"] for x in q["checks"]],
        )
    )
    from launch import supplements

    docs = supplements(d, table, dict(zip(OUTPUTS, [doc0, doc1, doc2, doc3])))
    if d["version"] == "2.0":
        from operations import docs20

        docs.update(docs20(d, table))
    return {name: txt + footer(txt) for name, txt in docs.items()}
