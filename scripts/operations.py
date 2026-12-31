"""V2.0. Decision inputs and output checks. Only consume the supplied archive."""

import re
from copy import deepcopy
import unicodedata
from decimal import Decimal
from insight_data import check, rows, REF
from launch import qualify

CENTER = "统一经营总控台.xlsx"
DOCS = ["新品定义与物料清单.md", "经营决策与复盘指南.md"]
AXES = ["消费需求", "竞争可进入性", "差异化空间", "盈利空间", "供应可行性", "品牌可进入性", "售后可控性"]
STEPS = ["购买动机", "选择理由", "使用体验", "预期落差", "推荐复购"]
HEADS = {
    "market": "维度|权重 %|当前依据|需要补充|缺口如何改变决策",
    "routes": "商品|角色|任务接近度|被选择的理由|争取或放弃的理由",
    "voice": "阶段|证据|可以判断|不能推出|验证",
    "risk": "部件|失效模式|主题|后果|发现难度|检测方法|阻断条件",
    "bom": "部件|材料与工艺要求|成本驱动|验收方法|不接受",
    "trade": "方案|用户价值|对手表现|代价|可视化|取舍",
    "prd": "定义项|项目目标|验收与例外",
    "learn": "原假设|试验|主指标|保护指标|继续条件|退出动作",
    "contrast": "对照组|评价商品|规格全文|说明",
    "measure": "参数|原始量一|原始量二|计算|固定条件",
}


def blank20():
    return {
        **{k: [] for k in HEADS},
        "code": "",
        "revision": "",
        "reference": "",
        "trial": [],
        "spec": {},
        "imageReadings": [],
        "signalThemes": {},
        "critical": [],
        "topics": [],
        "block": "",
        "process": [],
    }


def normal(text):
    return re.sub(r"\s", "", unicodedata.normalize("NFKC", text)).casefold()


# Keep complete tokens. Only a correctly grouped thousands separator can join digits.
TEXT_UNITS = {"部件", "材质", "工艺", "描述", "类型", "结构", "类别", "定性", "文本", "颜色"}
STEEL = r"(?:201|202|304|316|317|321|904)"
NUMBER = r"(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?"


def folded(text):
    return unicodedata.normalize("NFKC", text).casefold().strip()


def decimal_number(text):
    return Decimal(text.replace(",", ""))


def quantity(text, unit):
    result = re.fullmatch(f"({NUMBER})" + r"\s*(?:" + re.escape(normal(unit)) + ")?", folded(text))
    return decimal_number(result[1]) if result else None


def reading(value, unit):
    """Keep approximation, endpoints and tolerance in the proof identity."""
    if unit in TEXT_UNITS or not re.search(r"\d", folded(value)):
        return normal(value)
    part = "(" + NUMBER + r")\s*(?:" + re.escape(normal(unit)) + ")?"
    m = re.fullmatch(r"(约)?\s*" + part + r"(?:\s*(±|至|到|[-~–—])\s*" + part + r")?", folded(value))
    check(m, "图位判读数值或单位不符")
    approx, first, op, second = m.groups()
    low = decimal_number(first)
    high = None if second is None else decimal_number(second)
    if op and op != "±":
        check(low <= high, "图位判读区间倒置")
        op = "至"
    return approx, low, op, high


def check_option(label, value, unit, sku):
    source = folded(label)
    if unit in TEXT_UNITS:
        claim = folded(value).removeprefix("选项标注").removesuffix(",分件待验").strip()
        # Ignore layout gaps around words and punctuation, but never join parts of a model.
        def compact(text):
            return re.sub(r"(?<![a-z0-9]) | (?![a-z0-9])", "", " ".join(text.split()))
        source, claim = compact(source), compact(claim)
        if unit in {"部件", "材质", "工艺", "结构"}:
            measure = re.fullmatch(NUMBER + r" ?(?:ml|毫升|升|mm|cm|厘米|毫米|kg|g|克|%)", claim)
            if re.fullmatch(NUMBER + r" ?l", claim):
                measure = not re.fullmatch(STEEL + "l", claim) or re.search(
                    r"(?:容量|容积|装量)[:=]?" + re.escape(claim), source)
            # A color token, even in a separate option segment, cannot prove a part.
            shade = re.fullmatch(r"[\u4e00-\u9fff]{0,8}[色白黑红蓝绿黄紫粉灰棕橙]", claim)
            process = unit == "工艺" and (claim.endswith(("染色", "着色", "喷粉"))
                       or re.search(r"工艺[:=]?" + re.escape(claim), source))
            color = re.search(r"(?:颜色|色号)[:=]?" + re.escape(claim), source) or (shade and not process)
            check(not (measure or color), "选项参数与字段不符 " + sku)
        text = re.escape(claim)
        left = r"(?<![a-z0-9])(?<![0-9][.,])" if re.match("[a-z0-9]", claim) else ""
        right = r"(?![a-z0-9])" if re.search("[a-z0-9]$", claim) else ""
        if re.search(r"[0-9]$", claim):
            right += r"(?![.,][0-9]|\s+[a-z](?:$|[^a-z]))"
        check(claim and re.search(left + text + right, source), "选项未标明该参数 " + sku)
        return
    wanted = quantity(value, unit)
    check(wanted is not None, "选项未标明该参数或单位不符 " + sku)
    suffix = normal(unit)
    # Strip an explicit model prefix, not digits from a grouped number.
    source = re.sub(r"(?:型号|款号|编号)\s*[:=]?\s*[a-z0-9]+(?=[\s-])", "型号", source)
    token = r"(?<![a-z0-9.])(?<!\d,)(" + NUMBER + r")\s*"
    end = re.escape(suffix) + r"(?![a-z0-9])"
    # Match dimensions, not just the printed unit. No unit conversion is implied.
    families = ("ml 毫升 l 升", "g 克 kg 千克 公斤", "mm 毫米 cm 厘米 m 米")
    peers = next((g.split() for g in families if suffix in g.split()), [suffix])
    peer = "(?:" + "|".join(map(re.escape, peers)) + ")(?![a-z0-9])"
    separator = r"\s*[-~〜–—至到]\s*"
    # Exclude steel tokens from neighbouring units on either side of a separator.
    steel = r"(?<![a-z0-9.])(?<!\d,)" + STEEL + r"l(?![a-z0-9])"
    if suffix == "l":
        steel += r"(?=\s*(?:不锈|钢|内胆|材质|食品级))"
    source = re.sub(steel, "钢号", source)
    for match in re.finditer(token + end, source):
        before, after = source[:match.start()], source[match.end():]
        if re.search(r"(?:\d[.,]\s*|(?<![a-z0-9])\d+\s+|(?:^|[\s:(])[-−]\s*|[−±]\s*)$", before):
            continue
        if re.match(r"\s*(?:±|\+/-)", after):
            continue
        # A second measurement or bare endpoint forms a range. A pack count or grade does not.
        if re.search(token + "(?:" + peer + ")?" + separator + "$", before) or re.match(
                separator + NUMBER + r"\s*(?:" + peer + r"|(?=$|[，,。/;【(]))", after):
            continue
        if suffix == "l":
            if re.match(r"\s*(?:不锈|钢|内胆|材质|食品级)", after) or re.search(r"(?:不锈钢|材质|钢号)\s*[:=]?\s*$", before):
                continue
            if re.fullmatch(STEEL, match[1]) and not re.search(
                    r"(?:容量|容积|装量)\s*[:=]?\s*$", before):
                continue
        if decimal_number(match[1]) == wanted:
            return
    check(False, "选项数值或单位不符 " + sku)


def check_claims(d):
    p = d["plan"]
    a = p["operations"]
    bench = p["launch"]["bench"]
    units = {r[0]: r[1] for r in bench}
    readings = a["imageReadings"]
    rows(readings, 6, "图位判读", 0)
    proof = set()
    for sku, field, unit, value, photo, note in readings:
        image = d["photos"].get(photo)
        check(sku in d["skus"] and image and image["k"] == d["skus"][sku]["k"]
              and units.get(field) == unit, "图位、参数或规格不符 " + photo)
        proof.add((sku, field, reading(value, unit), photo))
    used = set()

    def verify(sku, field, text, representative=False):
        refs = REF.findall(text)
        value = REF.sub("", text).strip()
        if not refs:
            check(not re.search(r"\d", value) and any(x in value for x in ("待核","待测","不适用","另测","不比")),
                  "工程参数缺少可核证据 " + field)
            return
        check(len(refs) == 1 and value, "逐条提供工程参数证据 " + field)
        ref = refs[0]
        if ref in d["photos"]:
            key = (sku, field, reading(value, units[field]), ref)
            check(key in proof, "图位没有对应判读 " + field + " " + ref)
            used.add(key)
        elif ref in d["skus"]:
            check(ref == sku, "跨规格参数 " + sku)
            check_option(d["skus"][sku]["label"], value, units[field], sku)
        else:
            check(representative and not re.search(r"\d", value)
                  and any(r["key"] == ref and not r["exclude"] for r in d["reviews"]),
                  "评价不能证明规格数值 " + ref)

    for sku, fields in a["spec"].items():
        for name, text in fields.items():
            verify(sku, name, text)
    for row in bench:
        for brand, value in zip(p["brands"].values(), row[5:]):
            verify(brand["primary"], row[0], value, True)
    check(proof == used and len(proof) == len(readings), "多余或重复的图位判读")


def check_signals(d):
    from decision import repurchase_topic
    p, q = d["plan"], d["plan"]["decision"]
    links = p["operations"]["signalThemes"]
    check(isinstance(links, dict), "主题关联格式错误")
    for topic in p["themes"]:
        if "复购" in topic or "回购" in topic or (d.get("patch") in ("2.0.2", "2.0.3", "2.0.4", "2.0.5") and repurchase_topic(topic)):
            check(topic in q["recall"] and topic in links.values(), "复购主题须复核并关联场景")
    for signal, topic in links.items():
        check(signal in q["signals"] and topic in p["themes"], "关联场景或主题不存在")
        expected = {r["key"] for r in d["reviews"] if not r["exclude"] and topic in r["tags"]}
        check(set(q["signals"][signal][1]) == expected, "同口径场景与主题不一致 " + signal)


def without_reviews(plan, *, strict=True):
    """Build an evidence-only presentation once for HTML, books and all briefs.

    The input draft stays intact. Review-dependent narratives are not evidence
    even if their @ references have already been removed.
    """
    p = deepcopy(plan)
    unknown = "无可用评价，偏好待核"
    p.update(headline="仅核对规格、价格与图文", hypothesis="先验证实物和需求",
             limit=unknown, reviewNote=unknown, comparison="逐项比对页面标注，不按口碑排名",
             market="市场数据限于本批搜索样本，不能用于推断偏好")
    p["decisions"] = [["先核来源", "核验选中价格、商品图位与工程参数"], ["使用反馈", unknown]]
    p["needs"] = [["需求待验", "无原声", "待核", "先做样品测试"]]
    p["journey"] = [["选购", "核对规格", "页面标注", "使用过程待验证"]]
    p["opportunities"] = [["待评估", "样品验证", "仅有页面信息", "逐件核对", "待报价", "证据不足不放量"]]
    for brand in p["brands"].values():
        anchors = "、".join("@" + code for code in brand["anchors"])
        brand.update(focus="核对选项及图位", proof=anchors or "见归档图位", counter=unknown, action="实物复核后再判断")
    if "decision" not in p:
        return checked_without_reviews(p, strict)
    q, launch, op = p["decision"], p["launch"], p["operations"]
    q["entry"].update(建议="暂缓进入", 主攻="先核规格", 测价="只核本批标价与选中价",
                      优势="待实测", 风险=unknown, 下一步="补充有效评价与使用测试")
    q["users"] = [["场景待核", "实际试用", "待访谈", unknown]]
    for row in q["market"]:
        row[1:] = ["仅核对搜索与价格资料", "需求待验证"]
    for row in q["merch"]:
        row[3] = "只作试价参照"
    for row in q["parts"]:
        row[1] = "结构以图文和实物核对为准"
    for row in op["trade"]:
        row[2] = "待实测"
    for row in op["risk"]:
        row[1] = "待验证的失效模式"
    for row in launch["bench"]:
        for i, value in enumerate(row[5:], 5):
            if "待核" in value and not REF.search(value):
                row[i] = "待核"
    for row in q["fit"]:
        row[1:4] = ["待核"] * 3
        row[5:] = ["待核"] * (len(row) - 5)
    launch.update(alert=unknown, level="暂缓进入", spend="仅核价与样品验证",
                  front=[["核价","选项待核"],["图文对标","实物待测"],["样品验证","需求待核"]])
    for row in launch["sets"]:
        row[2] = "仅比较配置与价格，无有效原声"
    for row in launch["gates"]:
        row[1:3] = ["待核", "先核页面与样品"]
    for row in launch["faults"]:
        row[1] = "无可用评价"
    for row in launch["claims"]:
        row[1], row[3] = "待核", "无可用评价"
    for row in launch["lanes"]:
        row[2] = "核对所列选项"
    for row in launch["flow"]:
        row[1], row[4] = "待核", "通过实际试验验证"
    for row in op["voice"]:
        row[1:] = ["无可用评价", "待核", "不推断偏好", "补充使用证据"]
    for row in op["market"]:
        row[2] = "仅供验证，证据待补"
    for row in op["routes"]:
        row[3:] = ["选择原因待核", "核实需求后再判断"]
    return checked_without_reviews(p, strict)


def checked_without_reviews(p, strict):
    # Do not pass stale counts through other narrative fields, including
    # material copied from an older draft. Keep structural IDs and prices.
    stale = re.compile(r"(?:\d+|[一二三四五六七八九十百]+)\s*条(?:评价|评论|反馈|原声|追评|纳入)|"
                       r"(?:评价|评论|口碑|追评|原声|反馈).{0,16}\d+\s*(?:条|比|/)|"
                       r"(?:用户|消费者|买家|顾客)(?:普遍|一致|多数|都|很)?(?:偏好|更爱|喜欢|认可|反映|提到|认为|吐槽)|"
                       r"待核\s*(?:认可|肯定|说|提到|追评|反馈|反映|觉得|称)|"
                       r"(?:^|结论[：:]?\s*|获|均为|多数|一致|普遍|全是|清一色)(?:好评|差评|口碑好|口碑差)|"
                       r"(?:好评率|差评率|复购率)\s*[达为约]?\s*\d+|"
                       r"评价.{0,16}\d+\s*比\s*\d+")
    # Limit a disclaimer to its own proposition. Questions cannot certify their premise.
    audience = r"(?:用户|使用者|消费者|买家|顾客|客户|受访者|大家)"
    rate = r"(?:满意度|满意率|好评率|复购率|差评率|推荐率|口碑评分|平均评分)"
    neutral = re.compile(
        r"(?:(?:目前|暂时?|尚)?(?:无|没有)(?:足够|充分|任何)?(?:证据|依据)(?:证明|表明|显示|支持|认为|认定)?|"
        r"(?:目前|暂时?|尚)?(?:无法|不能|不)(?:仅凭.{1,8}?)?(?:判断|推断|推定|确认|确定|清楚))"
        rf"(?:{audience}?(?:的)?{rate}|{audience}|偏好|是否)(?:(?!{audience}|{rate}).){{0,36}}|未统计{rate}|"
        rf"(?:暂|尚)?无{audience}?(?:评价|评论|反馈)|无{audience}?偏好依据|需进一步调研用户偏好|"
        rf"{audience}?(?:的|是否)?(?:{rate}|复购意愿|偏好|满意|喜欢|认可|反馈)"
        r"(?:仍|尚)?(?:待核|未知|不清楚|待验证|暂无结论|未确认)"
    )
    unsupported = re.compile(
        rf"(?:{audience}|大众|多数人|很多人|[一二三四五六七八九十\d]+成)"
        r".{0,9}(?:偏好|偏爱|青睐|复购(?!率)|更爱|最爱|喜欢|满意|认可|好评|倾向|钟爱|首选|选择了|都说|推荐|反映|反馈|认为|吐槽|满分|五星)|"
        rf"(?:{rate}|五星|满分).{{0,7}}[零一二三四五六七八九十百千万\d]|"
        r"(?:[零一二三四五六七八九十百千万\d]+成|\d+(?:\.\d+)?%).{0,12}"
        r"(?:满意|认可|喜欢|推荐|好评|复购|更爱|青睐|偏好|满分|五星)|"
        r"(?:好评率|满意度|复购率|推荐率|差评率)(?:很|较|非常|极)?[高低]|"
        r"口碑(?:极佳|很好|很差|好|差)|(?:更喜欢|更青睐|更偏好|更爱|一致推荐|广受好评|五星好评|\d(?:\.\d+)?星好评)"
    )
    def neutral_clause(text):
        if neutral.fullmatch(text):
            return True
        # Only the questioned preference is tentative, never a preceding assertion.
        question = re.fullmatch(r"([^?%]*?)是否([^?%]+?)(?:\?|待验证)?", text)
        if question and (text.endswith(("?", "待验证")) or re.search(r"测试|调研|核实|验证|观察", question[1])):
            subject, query = question.groups()
            metric = re.fullmatch(rf"{audience}?的?{rate}", subject)
            return (metric or not unsupported.search(subject)) and not re.search(rf"{rate}.{{0,5}}\d|\d星", query)
        return re.fullmatch(
            rf"(?:{audience})?(?:对两款|两款对比时)?(?:更)?(?:喜欢|偏好|青睐)"
            rf"(?:哪一?[款种个](?:(?!{audience}|{rate})[^?%]){{0,10}}|[^?%]{{1,12}}还是[^?%]{{1,12}})\?", text)

    def check_remaining(o):
        if isinstance(o, dict):
            for v in o.values():
                check_remaining(v)
        elif isinstance(o, list):
            for v in o:
                check_remaining(v)
        elif isinstance(o, str):
            if strict:
                compact = re.sub(r"[\s\u200b-\u200f\u2060-\u206f\ufeff]", "", folded(o)).replace("回购", "复购")
                clauses = re.split(r"[,。;!、()【】\[\]<>]|(?<=\?)|(?<!\d)\.|但|然而|反而|而|且|不过|却|同时|实际上|事实上|仍然?(?!待|需)|依然|照样|因此|所以|据此", compact)
                # Rejoin unchecked fragments: punctuation alone must not detach a claim from its subject.
                remaining = ",".join(c for c in clauses if c and not neutral_clause(c))
                check(not unsupported.search(remaining) and not stale.search(remaining),
                      "无有效评价，仍有偏好或比例结论，请复核 " + o[:36])
                return
            check(not stale.search(o), "无有效评价，仍有历史评价结论，请复核 " + o[:36])
    check_remaining(p)
    if strict:
        # No free-form summaries survive an empty evidence base. Raw prices,
        # SKU evidence, photographs and the original input draft remain intact.
        p.update(mainNote="逐款核对主图标注，点击效果待实测。",
                 detailNote="逐项核对详情图位和实物，偏好待核。",
                 priceNote="对照所选规格及价格记录，不据此判断购买意愿。")
    return p


def prepare20(d, *, historical=False):
    qualify(d)
    p = d["plan"]
    a = p.get("operations")
    q = p["launch"]
    required = set(blank20())
    if historical:
        required -= {"imageReadings", "signalThemes"}
    check(isinstance(a, dict) and set(a) == required, "请 upgrade 并补齐 operations")
    for k, h in HEADS.items():
        rows(a[k], len(h.split("|")), k, 0 if k == "contrast" else 1)
    check(
        all(isinstance(a[k], str) and a[k].strip() for k in ["code", "revision", "block"])
        and len(a["code"]) <= 40
        and len(a["revision"]) <= 20,
        "缺项目标识或停止条件",
    )
    check(
        [r[0] for r in a["market"]] == AXES
        and sum(int(r[1]) for r in a["market"]) == 100
        and all(int(r[1]) > 0 for r in a["market"]),
        "七轴权重合计须为 100",
    )
    check([r[0] for r in a["voice"]] == STEPS, "购买路径须有五层")
    check(
        [r[0] for r in a["routes"]] == list(d["items"])
        and all(r[2] in ["1", "2", "3"] for r in a["routes"]),
        "竞争角色或任务定位不全",
    )
    check(
        len(a["trade"]) >= 3
        and len(a["risk"]) >= 3
        and len(a["bom"]) >= 4
        and len(a["prd"]) >= 6
        and len(a["learn"]) >= 3,
        "请完善取舍、风险、BOM、PRD 与回测",
    )
    check(all(r[2] in p["themes"] or r[2] == "待核" for r in a["risk"]), "风险主题未知")
    if not any(not r["exclude"] for r in d["reviews"]):
        check(a["topics"] == [] and a["contrast"] == [], "无可用评价时清空主题对照与分组")
    elif len(p["themes"]) == 1:
        check(a["topics"] == [] and a["contrast"] == [], "单主题不能计算交集")
    else:
        check(len(a["topics"]) == 2 and len(set(a["topics"])) == 2
              and set(a["topics"]) <= set(p["themes"]), "指定两个不同的主题")
    check(
        len(a["process"]) == 5 and all(isinstance(x, str) and x.strip() for x in a["process"]),
        "需要五段耗时定义",
    )
    specs = d["skus"]
    ok = {i for i, z in specs.items() if z["amount"] is not None and z["basis"] == "选中价"}
    check(a["reference"] in ok if ok else a["reference"] == "", "主参照必须为选中价")
    check(
        isinstance(a["trial"], list)
        and len(set(a["trial"])) == len(a["trial"]) <= 2
        and set(a["trial"]) <= ok,
        "试样参照最多两个已核价选项",
    )
    measures = [r[0] for r in q["bench"]]
    check(
        len(measures) == len(set(measures))
        and [r[0] for r in a["measure"]] == measures
        and all(r[3] in ("读数", "百分比", "求和", "差值", "定性") for r in a["measure"]),
        "量法和工程参数错位",
    )
    check(set(a["critical"]) <= set(measures) and len(a["critical"]) > 0, "缺关键验收项")
    for bench, measure in zip(q["bench"], a["measure"]):
        check((bench[4] == "人工") == (measure[3] == "定性"), "人工判定与量法不符")
        if bench[4] == "等于" and bench[1] in ("处", "次", "个") and bench[0] in a["critical"]:
            check(measure[3] == "读数", "关键缺陷应逐次记录")
    for id, fields in a["spec"].items():
        check(
            id in specs and isinstance(fields, dict) and set(fields) <= set(measures), "未识别的规格参数"
        )
        for name, val in fields.items():
            check(isinstance(val, str) and val.strip(), "参数为空请省略")
            for token in REF.findall(val):
                check(
                    token == id or (token in d["photos"] and d["photos"][token]["k"] == specs[id]["k"]),
                    "跨规格参数 " + id,
                )
    if not historical:
        check_claims(d)
        check_signals(d)
    sample = [r for r in d["reviews"] if not r["exclude"]]
    signals = []
    for group, k, option, note in a["contrast"]:
        rs = [r for r in sample if r["k"] == k and r["sku"] == option]
        check(rs and option, "评价分组无原始记录")
        t, u = a["topics"]
        signals.append(
            [
                group,
                len(rs),
                sum(t in r["tags"] for r in rs),
                sum(u in r["tags"] for r in rs),
                sum({t, u} <= set(r["tags"]) for r in rs),
                [r["key"] for r in rs],
            ]
        )
    check(len({(row[1], row[2]) for row in a["contrast"]}) == len(signals), "重复的评价分组")
    d["operations"] = {
        "scope": signals,
        "coverage": [len(ok), len({specs[i]["k"] for i in ok}), len(d["items"])],
    }
    if not sample and d.get("patch") in ("2.0.2", "2.0.3", "2.0.4", "2.0.5"):
        check(not p["themes"] and not p["voices"] and not p["decision"]["signals"],
              "无有效评价，请清空旧主题、摘录与场景线索")
        d["plan"] = without_reviews(p, strict=d.get("patch") in ("2.0.3", "2.0.4", "2.0.5"))
    d["version"] = "2.0"
    return d


def docs20(d, table):
    p = d["plan"]
    a = p["operations"]
    heading = (
        "# "
        + p["category"]
        + " · "
        + a["code"]
        + " / "
        + a["revision"]
        + ("\n\nV" + d.get("patch","2.0.1") + "　" if "factDigest" in d else "\n\nV2.0　")
        + p["period"]
        + "　归档研究，供内部验证。所有工程指标和售价均为待检验方案。\n\n"
    )

    def section(k, title):
        return table(title, HEADS[k].split("|"), a[k])

    item = heading + "**本轮投入**　" + p["launch"]["spend"] + "\n\n**暂停条件**　" + a["block"] + "\n\n"
    for key, title in [
        ("prd", "主样定义"),
        ("bom", "物料及加工询价"),
        ("risk", "失效与返样"),
        ("measure", "三轮原始量"),
        ("trade", "差异化取舍"),
    ]:
        item += section(key, title)
    item += (
        "\n全程从准备到复位，依次记录"
        + "、".join(a["process"])
        + "。同一条件下比较，用样品实测表的记录号回查照片。物料明细用于核价，禁止与整件报价重复计入。"
    )
    play = (
        heading
        + "先复制统一经营总控台。四本分岗表可单独填写，按项目编号、我方 SKU、修订及批次核对后只转录黄色输入格。独立表不会自动同步。不要改写空白模板。详见经营总控页步骤。\n\n"
    )
    for key, title in [
        ("market", "先补证，再评分"),
        ("routes", "竞争关系"),
        ("voice", "购买路径"),
        ("learn", "上市后的回测"),
    ]:
        play += section(key, title)
    play += (
        "\n首轮验样对照　"
        + ("、".join(a["trial"]) or "待核")
        + "。变更参照请另存新版本，不复用其他规格读数。先填总控 C5 的主审供应商，再看 C15 的建议。D19 至 E25 填每项 0 至 5 分及证据单号，C26 才显示得分。\n"
    )
    play += "\n### 操作顺序\n\n1. 在供应商报价表的甲列选定同一对标规格，三家使用同一计划售价、费率和推广条件。另表切换产品方案。先看起订、交付、预付和回款压力。零费用填 0。\n2. 依序核对测量条件与原始读数。进入试用前先检查关键缺陷。定性项需人工签认。任何阻断优先于分数。\n3. 同价同流量测试。填净回款及不含推广费的成本合计。加购改善但支付、获客或贡献恶化时先复核。扩大测试不等于采购许可。\n4. 以第 7、14、30 天为截至日分别录入累计数，不跨期相加。复盘缺失资料不能算通过。记录退款原因、结论和负责人。\n5. 在 Excel 内完整重算保存，使用报告中的本地导入。原始分析和打印快照不随填报改变。\n"
    if "factDigest" in d:
        play += "\n### 例外复核\n\n关键缺陷任一轮出现立即返样，观察量为零不得通过。百分比在测量明细 M 列核平，另计损耗填 N、O 列。亏损暂停与补登记同时执行。按日期顺序登记累计数，逐期补齐。评分全零先复核。库存假设退款全部回库且没有再售，C29 可填现金上限，未填只核货损预算。\n"
        if not any(not r["exclude"] for r in d["reviews"]):
            item = "无可用评价，规格和图文仅供核对，不推断用户偏好。\n\n" + item
            play = "无可用评价，用户动机均待验证。\n\n" + play
    if d.get("patch") in ("2.0.2", "2.0.3", "2.0.4", "2.0.5"):
        play += "\n### 提交前复核\n\n阶段复盘 O 列逐期核对资料，早期亏损且缺项时保持暂停。跨空行也查累计回退。主图、详情首屏与标题分别查双亏和指标冲突，未启动组不计。任一核平轮次未过线立即返样。测试人、描述与单据须有可见内容，凭证真实性另核。\n"
    if d.get("patch") in ("2.0.3", "2.0.4", "2.0.5"):
        play += f"\n### V{d['patch']} 填报要点\n\n有实际库存或退款原因就按该期核对。回款已小于已知成本时先暂停，缺项照补，不把空格当零。确认收货单缺失不掩盖双亏，三组分别要求复核人、独立复测和审批，打平同样适用。样品百分数用 0 至 100 的数值，八成填 80，勿直接键入 80%。无效目标先核对。\n"
    if d.get("patch") == "2.0.5":
        play += "\n主审供方需有可见名称或报价编号。同条件下加购改善而千曝支付下降、获客费升高或千曝贡献下降时，先复核，再补齐缺项。缺失值不可按零比较。\n"
    return dict(zip(DOCS, [item, play]))
