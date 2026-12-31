// Single offline workspace. The project brief stays separate from the current sample.
const q19 = p.launch,
  verified = prices.filter((x) => x.basis === '选中价' && Number.isFinite(x.amount));
let selected19 = -1;
const activeSku = (id) => {
  const s = skus[id],
    spec = $('#aSpec')?.value,
    part = $('#aContains')?.value.trim().toLowerCase();
  return (
    keys.includes(s.k) &&
    (selected19 < 0 || q19.sets[selected19][1].includes(id)) &&
    (!spec || s.label === spec) &&
    (!part || s.label.toLowerCase().includes(part))
  );
};
const accepts19 = (r) =>
  selected19 < 0 || q19.sets[selected19][1].some((id) => skus[id].k === r.k && skus[id].label === r.sku);
const packButtons = () =>
  q19.sets
    .map(([t], i) => modalButton('pack', i, t + ' · ' + data.release.groups[i][1] + ' 条'))
    .join('');
const live19 = (id) => '<div id="' + id + '"></div>';
const input19 = (id, t, type = 'text') =>
  '<input id="' +
  id +
  '" data-work aria-label="' +
  html(t) +
  '" placeholder="' +
  html(t) +
  '" maxlength="240" type="' +
  type +
  '">';
function front20() {
  const badge = (k, x) => '<div><small>' + html(k) + '</small><b>' + ref(x) + '</b></div>';
  return (
    '<div class="front19"><div><div class="eyebrow">' +
    html(p.channel + '　/　' + p.period + '　/　' + keys.length + ' 款 · ' + good.length + ' 条纳入') +
    '</div><h1>' +
    html(p.category) +
    ' <span>' +
    html(q19.level) +
    '</span></h1><h2>' +
    ref(q19.spend) +
    '</h2></div>' +
    photo(p.hero) +
    '</div>' +
    kpis20() +
    '<div class="fact19">' +
    badge('首选方案', entry['主攻']) +
    badge('试价参照', entry['测价']) +
    badge('成本放行', '先核出厂上限和首批货值，待报价') +
    '</div>' +
    '<div class="twins">' +
    ['三个机会', '三个风险']
      .map(
        (name, j) =>
          '<div class="short19"><b>' +
          name +
          '</b>' +
          q19.front
            .map((row, i) => '<div><small>0' + (i + 1) + '</small>　' + ref(row[j]) + '</div>')
            .join('') +
          '</div>',
      )
      .join('') +
    '</div>' +
    '<div class="warn19">' +
    ref(q19.alert) +
    '</div><div class="actions live">' +
    [
      ['经营总控', 'center20'],
      ['看对标', 'beside'],
      ['看评价', 'audit'],
      ['算成本', 'finance'],
      ['定方案', 'concept'],
      ['新品定义', 'prd20'],
    ]
      .map((x) => quick(...x))
      .join('') +
    '<button id="read20">5 分钟决策</button><button id="all20">展开全文</button>' +
    '</div><div class="onpaper">' +
    ref(p.limit) +
    '</div>'
  );
}
function setup19(groups) {
  const add = (g, id, nav, h, lead, content, linked = false) => {
    page(g, id, nav, h, lead, content);
    groups[g].push(id);
    if (linked) dynamic.add(id);
  };
  setup20(add);
  add(
    1,
    'gates',
    '进入条件',
    '现在可以承诺多少投入？',
    q19.level + ' · ' + q19.spend,
    tab(
      ['维度', '判断', '已知与缺口', '放行条件'],
      q19.gates.map(([k, v, a, b]) => [
        html(k),
        '<b class="lamp level' +
          (['建议进入', '通过', '有利', '可行', '可试'].includes(v)
            ? 1
            : /暂缓|风险高|阻断|有压力|先验证/.test(v)
              ? 3
              : 2) +
          '">' +
          html(v) +
          '</b>',
        ref(a),
        ref(b),
      ]),
    ) + note('判断为本项目的试验建议。单批搜索位置、付款文案和评价数量均不足以推算市场规模。'),
  );
  add(
    4,
    'beside',
    '我方对标',
    '把自己的方案放在第一列',
    '桌面选三款，手机选两款。主图与定位按整款展示。每列的价格、评价、参数按同一选项匹配，缺失留待核对。',
    '<div class="live" id="pinBar"></div>' +
      live19('pinGrid') +
      '<div class="live actions"><button data-desk>填写我方方案</button>' +
      quick('测量方法', 'bench') +
      '</div>',
    true,
  );
  add(
    4,
    'bench',
    '工程对标',
    '验样前先统一量法',
    '证据编号表示页面声明或用户观察。缺项留作待测，目标值仅作打样约束。',
    live19('metrics19') +
      '<div class="live actions"><button data-desk>登记读数和样品</button></div>' +
      note('三轮原始读数与逐次判定见《新品打样测试记录》。'),
    true,
  );
  add(
    4,
    'faults',
    '部件与返样',
    '买家反馈如何转成返样要求？',
    '假设需要复现。举例和改进方向基于完整归档，当前命中只计算筛选内主题，不能作为故障率。',
    live19('roots19'),
    true,
  );
  add(
    5,
    'lanes',
    '分组价格',
    '同一种用途里，价差在哪？',
    '各组从零到当前组最高价，价差与百分比以可见最低价为基准。价格按商品、规格全文和规格包含条件联动，原文筛选仅作用于评价。',
    live19('byLane'),
    true,
  );
  add(
    6,
    'couple',
    '共现与分歧',
    '同一条评价同时提到了什么？',
    '行列交叉是同时出现的条数。对角线为主题总量，点数字读原文。正负可重叠，零条不代表不存在。',
    live19('co19'),
    true,
  );
  add(
    6,
    'sequence',
    '抽样偏差',
    '只读前段，会漏掉什么？',
    '按各商品原始序号分段再排除。比较同一组筛选在截断前后的表现，本页保留后段作对照。平台顺序不代表时间。',
    live19('seg19'),
    true,
  );
  add(
    7,
    'intent',
    '关键词意图',
    '分别验证六种搜索意图',
    '拟测词来自品类推演。缺少真实流量和转化时，不对词量或竞争度排名。',
    textTable('类型|拟测词|需求假设|如何判断', q19.intent),
  );
  add(
    7,
    'creative',
    '标题与首屏',
    '三套首屏假设，拆开测试',
    '每次只换一项。固定规格、价格、流量和观察窗，先看千曝光加购，再看支付、退款和贡献。',
    textTable('备选标题|主图|详情首屏|启用条件', q19.creative) +
      band(
        '下一步',
        '先验证素材声明，再把素材编号和门槛填入《主图与详情页测试计划》。不同方向的组合不能直接归因到单一因素。',
      ),
  );
  add(
    8,
    'claims',
    '宣传与口碑',
    '页面承诺，用户如何感知？',
    '基于全批核对宣传与感知。无对应反馈仅说明本次未见，不能外推功能无效。',
    textTable('卖点|证据状态|页面|用户线索|表达限制', q19.claims),
  );
  add(
    9,
    'reorder',
    '详情重排',
    '先回答哪一个顾虑？',
    '百分数是原图顶部在已收录有效图总高度中的位置，不是浏览深度或流失率。',
    live19('steps19'),
    true,
  );
  add(
    11,
    'concept',
    '产品选择',
    '三套样品方案怎样取舍？',
    '保留项、舍弃项和退出条件都需要确认。价位来自竞品参照，不能替代成本报价。',
    textTable('顺序|场景|结构|取舍|定价参照|制造风险|继续条件', q19.concepts),
  );
  add(
    12,
    'calendar',
    '上市排期',
    '从立项到试销复盘',
    '建议排期从立项起算，日期与负责人待分配。完成须有交付记录。',
    textTable('阶段|岗位|计划|任务|交付物|下一步条件', q19.calendar) +
      '<div class="live" id="task19">' +
      tab(
        ['阶段', '负责人', '截止日', '进度', '交付编号', '检查'],
        q19.calendar.map(([x], i) => [
          html(x),
          input19('who' + i, x + '负责人'),
          input19('due' + i, x + '截止日', 'date'),
          '<select data-work aria-label="' +
            html(x) +
            '状态" id="doing' +
            i +
            '">' +
            opts(
              ['未开始', '进行中', '完成', '受阻'].map((n) => [n, n]),
              '未开始',
            ) +
            '</select>',
          input19('proof' + i, x + '交付编号'),
          '<b id="taskCheck' + i + '"></b>',
        ]),
      ) +
      '</div>',
  );
}
const costs = [
  '计划售价',
  '商家优惠',
  '出厂报价',
  '包装',
  '出库物流',
  '平台费率 %',
  '每单获客费',
  '每笔退款追加损失',
  '开模总额',
  '分摊支付单量',
  '其他每单费用',
  '全额退款率 %',
  '目标每单贡献',
  '起订件数',
  '首批件数',
];
const scenario = ['保守', '基准', '乐观'];
function financeView() {
  return (
    '<div class="calc18 live"><div class="income">' +
    scenario
      .map(
        (t, c) =>
          '<fieldset><legend>' +
          t +
          '</legend><select data-work id="refCost' +
          c +
          '" aria-label="' +
          t +
          '试价来源">' +
          opts(
            [
              ['', '自填价格'],
              ...verified.map((v) => [v.key, v.key + ' ' + fmt(v.amount) + ' ' + v.label]),
            ],
            '',
          ) +
          '</select>' +
          costs
            .map((x, i) => '<label>' + x + input19('m' + c + '-' + i, t + x, 'number') + '</label>')
            .join('') +
          '<div class="results" id="case' +
          c +
          '">待填</div></fieldset>',
      )
      .join('') +
    '</div><div class="actions"><button id="clearCost">清空试算</button></div><div id="contribution"></div><div id="econ20"></div></div>' +
    band(
      '统一口径',
      '确认收入 =（售价 − 优惠）× 留存率。留存率 = 1 − 全额退款率。默认退款货品可收回，货损另入退损。每单扣包装及出库费、平台费、预期退损、模具分摊和其他费用，再扣留存货值即保本获客费。',
    ) +
    band(
      '反推报价',
      '采购上限 =（确认收入 − 非采购成本 − 获客费 − 目标贡献）÷ 留存率。保本投产比 = 确认收入 ÷ 保本获客费。首次预算按全额采购加开模估算。',
    ) +
    note(
      '与询价工具使用相同模型。此页 5% 填 5，Excel 填 5%。无费用填 0，已扣的优惠不要重复填。退款率必须低于 100%。',
    )
  );
}
function econ(v) {
  const [price, discount, buy, wrap, ship, fee, ad, loss, mold, orders, other, rr, goal, moq, qty] = v;
  if (
    v.length !== 15 ||
    v.some((x) => !Number.isFinite(x) || x < 0) ||
    ![orders, moq, qty].every((x) => Number.isSafeInteger(x) && x > 0) ||
    price <= discount ||
    fee > 100 ||
    rr >= 100 ||
    qty < moq
  )
    return null;
  const keep = 1 - rr / 100,
    net = (price - discount) * keep,
    fixed = wrap + ship + (fee * net) / 100 + (rr * loss) / 100 + mold / orders + other,
    cap = net - fixed - buy * keep,
    gain = cap - ad,
    max = (net - fixed - ad - goal) / keep;
  const out = [net, fixed, cap, gain, max, qty * buy, qty * buy + mold];
  return out.every(Number.isFinite) ? out : null;
}
function compute() {
  let rows = [];
  scenario.forEach((t, c) => {
    const v = costs.map((_, i) => $('#m' + c + '-' + i).valueAsNumber),
      e = econ(v),
      box = $('#case' + c);
    if (!e) {
      box.textContent = v.some(Number.isNaN) ? '补齐条件再核算' : '核对价格、费率、起订和单量';
      return;
    }
    const [net, fixed, cap, gain, max, stock, cash] = e;
    box.innerHTML =
      '<b>' +
      (gain >= v[12] ? '贡献达标' : '暂缓下单') +
      ' · ' +
      fmt(gain) +
      '</b><br>采购上限 ' +
      fmt(max) +
      '<br>保本获客费 ' +
      fmt(cap) +
      '<br>保本投产比 ' +
      (cap > 0 ? (net / cap).toFixed(2) + ' 倍' : '不可达') +
      '<br>货值 ' +
      fmt(stock) +
      '<br>首批含模具 ' +
      fmt(cash);
    const stress = v.slice();
    stress[11] += 5;
    rows.push([t, fmt(net), fmt(fixed), fmt(gain), fmt(gain - v[6] * 0.2), fmt(econ(stress)?.[3])]);
  });
  finance20();
  $('#contribution').innerHTML = rows.length
    ? tab(
        ['情景', '确认收入', '非采购成本', '每单贡献', '获客费增 20% 后', '退款率增 5 个百分点后'],
        rows,
      )
    : '';
}
function summary19() {
  const query = $$('#auditControl select,#auditControl input')
    .filter((x) => x.value)
    .map((x) => x.getAttribute('aria-label') + ' ' + x.value);
  return [
    keys.map(label).join('、'),
    selected19 < 0 ? '整款范围' : q19.sets[selected19][0] + ' · ' + q19.sets[selected19][1].join('/'),
    scopes.find((x) => x[0] === state.scope)[1],
    ...query,
    sample(state.scope).length + ' 条',
  ].join('　/　');
}
const text19 = (id) => (paperState ? '待填' : $('#' + id)?.value.trim() || '待填');
const chooseRows = (set, t) =>
  set.length ? modalButton('selection', reviewMatches.push(set) - 1, t ?? set.length) : '—';
const tagged = (rs, t) => rs.filter((r) => r.tags.includes(t));
function lane19() {
  return (
    q19.lanes
      .map(([name, list, why, next]) => {
        const xs = list
          .split(/\s+/)
          .filter(activeSku)
          .map((id) => skus[id])
          .sort((a, b) => a.amount - b.amount);
        if (!xs.length) return '';
        const lo = xs[0].amount,
          high = xs.at(-1).amount;
        return (
          '<div class="lane19"><div><b>' +
          html(name) +
          '</b><br>' +
          fine(xs[0].basis + '　0 — ' + fmt(high)) +
          '</div><div>' +
          xs
            .map(
              (x) =>
                '<button data-ref="' +
                x.key +
                '" class="meter"><b>' +
                x.key +
                '</b><i><em style="width:' +
                (100 * x.amount) / Math.max(0.01, high) +
                '%"></em></i><span>' +
                fmt(x.amount) +
                '</span></button><div class="tiny">' +
                (x.amount === lo
                  ? xs.length > 1
                    ? '组内基准'
                    : '单个参照'
                  : '+' +
                    fmt(x.amount - lo) +
                    (lo ? '　+' + ((x.amount / lo - 1) * 100).toFixed(1) + '%' : '')) +
                '</div>',
            )
            .join('') +
          '</div><div>' +
          (xs.length === list.trim().split(/\s+/).length
            ? ref(why) + '<br>' + fine(next)
            : fine('已筛选部分选项，暂不套用整组判断。')) +
          '</div></div>'
        );
      })
      .join('') || tip('本组没有可比的核价行。')
  );
}
function co19(rows) {
  const ts = q19.spotlight;
  const both = (a, b) => tagged(tagged(rows, a), b);
  const portrait = ['认可', '困扰']
    .map((s, i) => {
      const rs = rows.filter((r) => r.tags.some((t) => p.themes[t][0] === s));
      return (
        '<div class="tone19 tone' +
        i +
        '"><b>' +
        s +
        ' ' +
        chooseRows(rs, rs.length + ' / ' + rows.length) +
        '</b><div><i style="width:' +
        (100 * rs.length) / Math.max(1, rows.length) +
        '%"></i></div></div>'
      );
    })
    .join('');
  const mat = tab(
    ['同条共现', ...ts],
    ts.map((a) => [
      html(a),
      ...ts.map((b) => {
        const r = both(a, b);
        return (
          '<div class="cross19" style="background:rgba(29,131,109,' +
          (0.04 + (0.37 * r.length) / Math.max(1, rows.length)) +
          ')">' +
          (r.length ? chooseRows(r) : rows.length ? '0' : '—') +
          '</div>'
        );
      }),
    ]),
    'matrix co19',
  );
  return (
    '<div class="tones19">' +
    portrait +
    '</div>' +
    mat +
    q19.contrasts
      .map(([a, b, why, how]) => {
        const n = both(a, b).length;
        return (
          '<p><strong>' +
          html(a + ' × ' + b) +
          ' · ' +
          n +
          ' 条</strong>　' +
          (n ? ref(why) + '　' + ref(how) : '当前未见共现，保留为待验证问题。') +
          '</p>'
        );
      })
      .join('')
  );
}
function segments19() {
  const all = sample(state.scope === 'unique' ? 'unique' : 'all');
  const segments = keys.flatMap((k) => {
    const rs = all.filter((r) => r.k === k),
      early = rs.filter((r) => r.n <= cut),
      late = rs.filter((r) => r.n > cut);
    if (!early.length || !late.length) return [];
    return names
      .map((t) => {
        const x = tagged(early, t),
          y = tagged(late, t),
          diff = 100 * (y.length / late.length - x.length / early.length);
        return [k, t, x, early, y, late, diff];
      })
      .filter((v) => v[2].length + v[4].length > 0)
      .sort((a, b) => Math.abs(b[6]) - Math.abs(a[6]))
      .slice(0, 4);
  });
  const group = (x, all) =>
    x.length ? chooseRows(x, x.length + ' / ' + all.length) : '0 / ' + all.length;
  return (
    (segments.length
      ? tab(
          ['商品', '差异较大的主题', '前 ' + cut + ' 条内', '后段', '后减前 · 百分点'],
          segments.map(([k, t, x, a, y, b, d]) => [
            html(label(k)),
            html(t),
            group(x, a),
            group(y, b),
            (d > 0 ? '+' : '') + d.toFixed(1),
          ]),
        )
      : tip('当前组合没有同时包含前后段的商品，不能判断截断影响。')) +
    note('每款至多展示四个差异较大的主题。只有一段的商品不算差值，样本小会放大波动。')
  );
}
function repaint19(rs) {
  refreshLinked();
  const summary = summary19();
  $('#count19').textContent = rs.length + ' 条';
  $('#count19').title = summary;
  $('#count19').setAttribute('aria-label', summary);
  $('#now19').textContent = summary;
  $('#active19').textContent = selected19 < 0 ? '' : q19.sets[selected19][2];
  const pairs = p.pairs.map(([, a, b]) => activeSku(a) && activeSku(b));
  for (const sel of ['#prices', '#linkage']) {
    $$(sel + (sel === '#prices' ? ' .pair' : ' tbody tr')).forEach((el, i) => (el.hidden = !pairs[i]));
    const msg = $(sel + ' .noPairs');
    if (msg) msg.hidden = pairs.some(Boolean);
  }
  if ($('#prices .band'))
    $('#prices .band').hidden =
      selected19 >= 0 || keys.length !== allKeys.length || !!$('#aSpec').value || !!$('#aContains').value;
  $('#byLane').innerHTML = lane19();
  $('#co19').innerHTML = co19(rs);
  $('#seg19').innerHTML = segments19();
  $('#roots19').innerHTML = tab(
    ['部件', '全批反馈', '根因假设', '验证方式', '改善', '本组命中'],
    q19.faults.map(([a, b, c, d, e, t]) => [
      ...[a, b, c, d, e].map(ref),
      html(t) + ' ' + chooseRows(tagged(rs, t)),
    ]),
  );
  feedback20(rs);
  const flows = q19.flow.filter(([id]) => keys.includes(photos[id].k));
  $('#steps19').innerHTML = flows.length
    ? tab(
        ['图片 · 起点', '顾虑', '现有表达', '建议前移', '观察指标'],
        flows.map(([id, ...xs]) => [
          ref('@' + id) + ' · ' + photos[id].start.toFixed(1) + '%',
          ...xs.map(ref),
        ]),
      )
    : tip('本组没有已标记的重排节点。');
  pin19();
  $$('#linkage tbody tr').forEach((row, i) =>
    row.querySelectorAll('[data-lib="reviews"]').forEach((el, j) => {
      const id = p.pairs[i][j + 1],
        n = rs.filter((r) => r.k === skus[id].k && r.sku === skus[id].label).length;
      el.textContent = n + ' 条' + (n < 5 ? ' · 稀少' : '');
      el.disabled = !n;
    }),
  );
  const ids = new Set(rs.map((r) => r.key));
  $$('#voices .voices>div').forEach((el, i) => (el.hidden = !ids.has(p.voices[i][1])));
  $('#voices .noPairs').hidden = p.voices.some((v) => ids.has(v[1]));
  const narrow = keys.length !== allKeys.length || selected19 >= 0 || rs.length !== good.length;
  if (narrow) {
    const ranked = guide.fit
      .map(([title, t]) => [title, t, tagged(rs, t)])
      .sort((a, b) => b[2].length - a[2].length);
    $('#fit').innerHTML = tab(
      ['需求', ...keys.map(label)],
      ranked.map(([title, t, set]) => [
        html(title) + '<br>' + fine(t),
        ...keys.map((k) => {
          const z = rs.filter((r) => r.k === k),
            x = set.filter((r) => r.k === k);
          return !z.length || t === '待核'
            ? '—'
            : x.length
              ? chooseRows(x, x.length + ' / ' + z.length)
              : '0 / ' + z.length;
        }),
      ]),
      'matrix',
    );
    $('#quadrants').innerHTML =
      tip('当前筛选不足以沿用全批重要性与满足度。按命中数列复核顺序，不能由频次直接决定立项。') +
      tab(
        ['需求', '当前条数', '复核动作'],
        ranked.map(([title, t, set]) => [
          html(title),
          chooseRows(set),
          !set.length
            ? '待补证据'
            : { 认可: '保留体验', 困扰: '尝试复现', 期待: '先问需求', 观察: '核对场景' }[
                p.themes[t]?.[0]
              ] || '待复核',
        ]),
      );
  }
  for (const el of $$('.scopetag')) {
    el.title = summary;
    el.textContent = '联动 · ' + keys.join('') + ' · ' + rs.length + ' 条';
  }
  for (const t of $$('#roots19 table,#seg19 table,#steps19 table,#quadrants table')) {
    t.classList.add('fold');
    for (const row of t.tBodies[0].rows)
      [...row.cells].forEach((td, i) => (td.dataset.label = t.rows[0].cells[i].textContent));
  }
}
function download19(name, value, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([value], { type }));
  a.download = p.category + '-' + name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function filtered19() {
  const rs = sample(state.scope),
    name = p.category + ' · 当前筛选';
  const facts = names
    .map((t) => [t, p.themes[t][0], tagged(rs, t).length])
    .filter((x) => x[2])
    .sort((a, b) => b[2] - a[2]);
  const skuRows = prices
    .filter((x) => activeSku(x.key) && ['选中价', '标价'].includes(x.basis) && Number.isFinite(x.amount))
    .map((x) => [
      x.key,
      brands[x.k].name,
      x.label,
      x.basis,
      fmt(x.amount),
      rs.filter((r) => r.k === x.k && r.sku === x.label).length,
    ]);
  const fixed = (h, xs) =>
    tab(
      h.split('|'),
      xs.map((x) => x.map(html)),
    );
  const source =
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;;style-src &apos;unsafe-inline&apos;;base-uri &apos;none&apos;"><title>' +
    html(name) +
    '</title><style>body{font:16px/1.7 system-ui;color:#103f39;max-width:68rem;margin:auto;padding:5%}.scroll{overflow:auto}table{width:100%;min-width:580px;border-collapse:collapse}td,th{padding:8px;text-align:left;border-bottom:1px solid #ccd;width:auto;overflow-wrap:anywhere}th{background:#e9f3ef}td:first-child{min-width:5em}h2{margin-top:2em}</style><h1>' +
    html(name) +
    '</h1><p>V2.0.5　' +
    html(p.period) +
    '<br>' +
    html(summary19()) +
    '</p><p>价格按商品及规格筛选展示。日期和文字条件只限定评价，价格为归档观察。多标签不能相加，样本不能代表销量或满意率。</p><h2>价格及匹配数</h2>' +
    fixed('编号|商品|规格|口径|价格|当前匹配', skuRows) +
    '<h2>命中主题</h2>' +
    fixed(
      '主题|倾向|条数|提及占比',
      facts.map((x) => [...x, per(x[2], rs.length)]),
    ) +
    '<h2>原文与追评</h2>' +
    fixed(
      '编号|原日期|规格|原文|追评|主题',
      rs.map((x) => [x.key, x.date, x.sku, x.body, x.more, x.tags.join('、')]),
    ) +
    '</html>';
  download19('当前筛选.html', source, 'text/html;charset=utf-8');
}
const draftFields = () => $$('[data-work]');
function record19() {
  return {
    version: '2.0',
    snapshot: data.snapshot,
    category: p.category,
    values: Object.fromEntries(draftFields().map((x) => [x.id, x.value])),
  };
}
function restore19(o) {
  if (
    o?.version !== '2.0' ||
    o.snapshot !== data.snapshot ||
    o.category !== p.category ||
    !o.values ||
    Object.keys(o.values).length !== draftFields().length
  )
    return false;
  for (const x of draftFields()) {
    const v = o.values[x.id],
      probe = x.cloneNode(true);
    if (typeof v !== 'string' || v.length > (x.maxLength > 0 ? x.maxLength : 240)) return false;
    probe.value = v;
    if (probe.value !== v) return false;
  }
  for (const x of draftFields()) x.value = o.values[x.id];
  return true;
}
function persist19() {
  const ok = writePref('draft', record19());
  $('#saveState').textContent = ok ? '已保存到本机，可下载备份' : '仅本次有效，请下载 JSON 备份';
  updateTasks();
}
function updateTasks() {
  q19.calendar.forEach((_, i) => {
    const s = $('#doing' + i).value;
    $('#taskCheck' + i).textContent =
      s === '完成'
        ? ['who', 'due', 'proof'].every((n) => $('#' + n + i).value.trim())
          ? '完成'
          : '待补记录'
        : s === '受阻'
          ? '受阻'
          : !$('#due' + i).value
            ? '待排期'
            : new Date($('#due' + i).value + 'T23:59:59') < new Date()
              ? '逾期'
              : '跟进';
  });
  task20();
}
function bind19() {
  $('#workbar').insertAdjacentHTML(
    'beforeend',
    '<button id="count19"></button><button data-desk>工作台</button><button id="slice19">导出筛选</button>',
  );
  $('#auditControl').insertAdjacentHTML(
    'beforebegin',
    '<div class="live"><div class="actions">' +
      packButtons() +
      '<button data-pack="-1">整批重置</button></div><p id="now19"></p><div id="active19"></div></div>',
  );
  const fields = [
    ['myName', '我方名称'],
    ['myScene', '主图方案'],
    ['myPrice', '目标价及配置'],
    ['myValue', '人群与场景'],
    ['myPlus', '优势假设'],
    ['myRisk', '风险'],
    ['myQuote', '供应商与报价单号'],
    ['mySample', '样品编号与轮次'],
  ];
  document.body.insertAdjacentHTML(
    'beforeend',
    '<nav id="dock19"><button id="quick19">首页速览</button><button data-place="beside">对标</button><button data-place="audit">筛评价</button><button data-place="finance">试算</button><button data-place="calendar">任务</button></nav><dialog id="desk19"><div class="bar"><strong>我的项目 · ' +
      html(p.category) +
      '</strong><button data-close="desk19" aria-label="关闭">×</button></div><div class="scopeBody">' +
      '<p id="saveState">仅保存本机，移动报告前先下载备份。</p><div class="actions"><button id="save19">下载填写记录</button><button id="import19">恢复 JSON</button><input hidden type="file" id="load19" accept=".json"><button id="filtered19">导出筛选版 HTML</button></div><small>恢复会替换本页已填写的字段。仅接收同一批次记录。筛选版只含选定范围的商品价格、主题和原文，不含个人填报。</small><h3>我方方案</h3><div class="inputs19">' +
      fields.map(([id, t]) => '<label>' + t + input19(id, t) + '</label>').join('') +
      '</div><h3>样品实测</h3><div class="inputs19">' +
      q19.bench
        .map(
          ([x, u], i) =>
            '<label>' + html(x + ' · ' + u) + input19('measure' + i, '实测或待复核') + '</label>',
        )
        .join('') +
      '</div><h3>决策与后续</h3><textarea id="myNote" data-work maxlength="3000" aria-label="决策记录" placeholder="记录投入条件、结论与下一次复核时间"></textarea><div class="actions"><button data-place="beside">查看对标</button><button data-place="finance">填写试算</button><button data-place="calendar">更新进度</button></div></div></dialog>',
  );
  if (restore19(readPref('draft', null))) $('#saveState').textContent = '已载入本机填报';
  compute();
  updateTasks();
  document.addEventListener('input', (e) => {
    const x = e.target;
    if (!x.hasAttribute('data-work')) return;
    if (x.id.startsWith('refCost')) {
      const id = x.id.at(-1);
      $('#m' + id + '-0').value = x.value ? skus[x.value].amount : '';
    } else if (/^m\d-0$/.test(x.id)) $('#refCost' + x.id[1]).value = '';
    persist19();
    if (x.closest('#desk19')) pin19();
  });
  document.addEventListener('change', (e) => {
    if (e.target.closest('#pinBar') && e.target.type === 'checkbox') pin19();
  });
  $('#load19').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    try {
      if (file.size > 1000000 || !restore19(JSON.parse(await file.text()))) throw Error();
      compute();
      pin19();
      persist19();
    } catch {
      $('#saveState').textContent = '文件不适用或格式有误，已保留当前记录';
    }
  };
  document.addEventListener('click', (e) => {
    const x = e.target.closest('button');
    if (!x) return;
    const d = x.dataset;
    if (d.pack !== undefined) {
      const fromDialog = $('#scopePanel').open;
      const i = +d.pack;
      if (i < 0) {
        state.scope = 'all';
        choose(allKeys, false);
        change('scope', 'all');
      } else choose([...new Set(q19.sets[i][1].map((k) => skus[k].k))], true, i);
      if (!fromDialog) reveal('audit');
    }
    if (d.desk !== undefined) $('#desk19').showModal();
    if (x.id === 'count19') reveal('audit');
    if (x.id === 'save19')
      download19('填报记录.json', JSON.stringify(record19(), null, 2), 'application/json');
    if (x.id === 'import19') $('#load19').click();
    if (['slice19', 'filtered19'].includes(x.id)) filtered19();
    if (x.id === 'quick19') {
      displayRoles(role === 1 ? 0 : 1);
      reveal('start');
    }
    if (d.place) {
      $('#desk19').close();
      reveal(d.place);
    }
  });
}
