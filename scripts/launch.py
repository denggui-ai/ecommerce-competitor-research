"""Offline release planning. Keep observations separate from proposed tests."""

import json, os, subprocess, tempfile
from pathlib import Path
from insight_data import check, rows, REF

TOOLS = [
    "供应商询价与成本核算.xlsx",
    "新品打样测试记录.xlsx",
    "主图与详情页测试计划.xlsx",
    "新品上市及经营复盘.xlsx",
]
DIMENSIONS = [
    "需求持续性",
    "竞争强度",
    "品牌壁垒",
    "价格空间",
    "产品差异化",
    "供应链",
    "售后风险",
    "盈利空间",
]
SCHEMA = {
    "gates": "维度|结论|证据与缺口|放行条件",
    "faults": "部件|用户反馈|根因假设|验证方式|改进方向|统计主题",
    "claims": "卖点|证据状态|页面表达|用户线索|验证或文案限制",
    "bench": "参数|单位|目标或限制|测量方法|判定方向",
    "concepts": "顺序|场景与方案|结构与参数|保留与取舍|价格与成本|开发难点|试样或退出条件",
    "intent": "词组|拟测词|意图|验证方式",
    "creative": "标题方案|首图|第一屏|启用条件",
    "flow": "详情图|用户顾虑|当前表达|我方顺序|验证指标",
    "calendar": "阶段|负责岗位|计划交期|任务|验收物|放行条件",
    "front": "机会|风险",
    "lanes": "参照市场|规格编号|对手与购买理由|需要验证",
    "contrasts": "主题一|主题二|同条反馈的解释|下一步",
}


def blank():
    return {
        **{name: [] for name in SCHEMA},
        "level": "",
        "spend": "",
        "alert": "",
        "sets": [],
        "spotlight": [],
    }


def subset(d, ids):
    codes = {(d["skus"][i]["k"], d["skus"][i]["label"]) for i in ids}
    return [r for r in d["reviews"] if not r["exclude"] and (r["k"], r["sku"]) in codes]


def qualify(d):
    p = d["plan"]
    q = p.get("launch")
    check(isinstance(q, dict), "请用 upgrade 补齐 launch 后再运行")
    check(
        q["level"] in ["建议进入", "有条件进入", "暂缓进入"]
        and all(isinstance(q[k], str) and q[k].strip() for k in ["spend", "alert"]),
        "缺进入判断、投入或偏差提示",
    )
    for k, h in SCHEMA.items():
        width = len(h.split("|")) + (len(d["items"]) if k == "bench" else 0)
        rows(q[k], width, k, 0 if k in ["lanes", "flow", "contrasts"] else 1)
    check([r[0] for r in q["gates"]] == DIMENSIONS, "进入条件须含八项")
    check(
        [r[0] for r in q["calendar"]] == ["立项", "采购", "打样", "设计", "上架", "测试", "复盘"],
        "七阶段计划顺序错误",
    )
    check(
        len(q["concepts"]) == len(q["creative"]) == len(q["front"]) == 3 and len(q["bench"]) >= 4,
        "需三套决策与素材及参数表",
    )
    check(
        {x[0] for x in q["intent"]} == {"类目", "属性", "功能", "场景", "痛点", "长尾"}, "关键词须分六组"
    )
    check(len(q["faults"]) >= 3 and len(q["claims"]) >= 4, "补充根因与宣传核对")
    check(
        len(set(q["spotlight"])) == len(q["spotlight"])
        and set(q["spotlight"]) <= set(p["themes"])
        and (q["spotlight"] or not p["themes"]),
        "重点主题无效",
    )
    check(
        all(
            t in ("有利", "可试", "可行", "待核", "先验证", "有压力", "暂缓", "风险高", "阻断", "通过")
            for k, t, *_ in q["gates"]
        ),
        "进入状态不明确",
    )
    if p["themes"]:
        check(len({r[1] for r in q["claims"]}) >= 4, "宣传核对需要四类证据状态")
    check(len(q["spotlight"]) <= 6, "共现聚焦至多六个主题")
    check(q["contrasts"] or len(p["themes"]) < 2, "请选择需要核验的关联或矛盾")
    keys = list(p["brands"])
    for a, b, *_ in q["contrasts"]:
        check(a != b and {a, b} <= set(p["themes"]), "共现主题无效")
    for r in q["faults"]:
        check(r[-1] in p["themes"] or r[-1] == "待核", "部件未关联有效主题")
    for r in q["bench"]:
        check(r[4] in ["不低于", "不高于", "等于", "人工"], "参数判定方向错误")
        for k, v in zip(keys, r[5:]):
            check(all(x.startswith(k) for x in REF.findall(v)), "参数表串款 " + k)
    for k, *_ in q["flow"]:
        check(k in p["decision"]["nodes"], "详情节点未定位 " + k)
    check(bool(q["flow"]) == bool(p["decision"]["nodes"]), "缺少详情重排计划")
    ok = {i for i, s in d["skus"].items() if s["basis"] in ("标价", "选中价") and s["amount"] is not None}
    for name, ids, *_ in q["lanes"]:
        chosen = ids.split()
        check(
            chosen
            and len(set(chosen)) == len(chosen)
            and set(chosen) <= ok
            and len({d["skus"][k]["basis"] for k in chosen}) == 1,
            "分组内价格不可混用或无效",
        )
    check(not ok or q["lanes"], "缺少价格分组")
    check(
        (not ok or q["sets"]) and len(set(x[0] for x in q["sets"])) == len(q["sets"]), "缺少或重复规格组"
    )
    counts = []
    for name, ids, guard in q["sets"]:
        check(
            name.strip()
            and guard.strip()
            and isinstance(ids, list)
            and ids
            and set(ids) <= ok
            and len(set(ids)) == len(ids),
            "规格组成员无效",
        )
        labels = [(d["skus"][x]["k"], d["skus"][x]["label"]) for x in ids]
        check(len(set(labels)) == len(ids) and all(l for _, l in labels), "同一规格不能重复计数")
        rr = subset(d, ids)
        counts.append([name, len(rr), [len(subset(d, [k])) for k in ids], sum(not r["tags"] for r in rr)])
    stats = []
    for k in keys:
        valid = [r for r in d["reviews"] if r["k"] == k and not r["exclude"]]
        before = [r for r in valid if r["n"] <= d["cut"]]
        if not before or len(valid) == len(before):
            continue
        for t in p["themes"]:
            early = sum(t in r["tags"] for r in before)
            total = sum(t in r["tags"] for r in valid)
            if total:
                stats.append(
                    [k, t, early, len(before), total - early, len(valid) - len(before), total, len(valid)]
                )
    d["version"] = "1.9"
    d["release"] = {"groups": counts, "order": stats}
    return d


def supplements(d, table, docs):
    if d["version"] not in ("1.9", "2.0"):
        return docs
    q = d["plan"]["launch"]
    for key, sections in zip(
        docs,
        [
            ["faults", "bench", "concepts"],
            ["gates", "lanes", "intent"],
            ["creative", "claims", "flow"],
            ["calendar", "contrasts"],
        ],
    ):
        for name in sections:
            labels = SCHEMA[name].split("|")
            if name == "bench":
                labels += [k + " " + v["name"] for k, v in d["plan"]["brands"].items()]
            docs[key] += table(
                {
                    "faults": "根因假设",
                    "bench": "工程对标",
                    "concepts": "产品选择",
                    "gates": "市场进入",
                    "lanes": "分组定价",
                    "intent": "流量测试",
                    "creative": "标题与首屏",
                    "claims": "宣传与感知",
                    "flow": "详情顺序",
                    "calendar": "上市计划",
                    "contrasts": "关联需求",
                }[name],
                labels,
                q[name],
            )
    return docs


def concept_refs(d, basis):
    """Use the explicit price evidence of this concept, never its position in a list."""
    codes = list(dict.fromkeys(i for i in REF.findall(basis) if i in d["skus"]))
    labels = []
    for code in codes:
        row = d["skus"][code]
        check(row["amount"] is not None and row["basis"] in ("选中价", "标价"), "方案引用无效价格 " + code)
        labels.append(code + ("（仅标价）" if row["basis"] == "标价" else ""))
    return " / ".join(labels) or "待核价"


def make_tools(d, folder, tools=None):
    runtime = Path(
        os.environ.get(
            "ECR_RUNTIME",
            str(Path.home() / ".cache/codex-runtimes/codex-primary-runtime/dependencies/node"),
        )
    )
    check(
        (runtime / "bin/node").is_file() and (runtime / "node_modules/@oai/artifact-tool").is_dir(),
        "需要本地 Node 与 Artifact Tool，见 references/launch.md",
    )
    p = d["plan"]
    q = p["launch"]
    # Send the builder only per-project instructions and price facts. No photos or review bodies.
    selected = {
        k: [p["brands"][s["k"]]["name"], s["label"], s["basis"], s["amount"]]
        for k, s in d["skus"].items()
        if s["basis"] == "选中价" and s["amount"] is not None
    }
    from operations import CENTER

    doc = dict(
        category=p["category"],
        period=p["period"],
        tools=TOOLS + [CENTER],
        requested=tools,
        ops=p["operations"],
        conceptRefs=[concept_refs(d, row[4]) for row in q["concepts"]],
        snapshot=d["snapshot"],
        refs=selected,
        brands=[b["name"] + " · " + (b["primary"] or "待核") for b in p["brands"].values()],
        variants=[
            [k, z["label"], z["basis"], z["amount"]]
            for k, z in d["skus"].items()
            if z["basis"] in {"选中价", "标价"} and z["amount"] is not None
        ],
        **{k: q[k] for k in ["calendar", "bench", "creative", "sets", "concepts"]},
    )
    with tempfile.TemporaryDirectory() as work:
        w = Path(work)
        (w / "node_modules").symlink_to(runtime / "node_modules", target_is_directory=True)
        builder = Path(__file__).with_name("workbooks.mjs").read_text()
        builder = builder.replace("/*control*/", Path(__file__).with_name("control.mjs").read_text())
        (w / "workbooks.mjs").write_text(builder)
        subprocess.run(
            [str(runtime / "bin/node"), str(w / "workbooks.mjs"), str(w)],
            input=json.dumps(doc, ensure_ascii=False),
            text=True,
            cwd=w,
            check=True,
        )
        for name in tools if tools is not None else doc["tools"]:
            (folder / name).write_bytes((w / name).read_bytes())
