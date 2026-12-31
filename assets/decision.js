// Decision pages consume the authored plan. The observed data stay immutable.
const firstMain = (k) => allPhotos(k, '主图')[0]?.key;
const words = Object.entries(guide.terms),
  entry = guide.entry;
const allDetails = dkeys.slice(),
  allTopics = Object.keys(guide.signals);
const groups = [['全部商品', allKeys], ['直接竞品', guide.direct], ...Object.entries(guide.segments)];
const roles = [
  ['全部', null],
  ['30 秒速览', []],
  ['产品开发', [0, 2, 3, 4, 6, 10, 11, 13]],
  ['电商运营', [0, 1, 2, 5, 6, 7, 8, 12, 13]],
  ['视觉设计', [0, 3, 7, 8, 9, 12, 13]],
  ['5 分钟', null],
];
const links = {
  entry: '市场判断',
  audience: '使用任务',
  structure: '产品拆解',
  finance: '经营试算',
  audit: '评价复核',
  keyword: '标题分析',
  preview: '搜索预览',
  diagnosis: '首图诊断',
  timeline: '图文位置',
  match: '需求满足度',
  priority: '机会四象限',
  merch: 'SKU 方案',
  tests: '样品验收',
  experiments: '投放实验',
};
const dynamic = new Set([
  'position',
  'features',
  'bridge',
  'prices',
  'linkage',
  'audit',
  'wall',
  'preview',
  'diagnosis',
  'timeline',
  'height',
  'detail',
  'match',
  'voices',
  'priority',
]);
const piece = (id, h, lead, content, foot = '') => page(0, id, links[id], h, lead, content, foot);
const modalButton = (k, i, t) =>
  '<button class="sub" data-' + k + '="' + html(i) + '">' + html(t) + '</button>';
const fine = (v) => '<span class="fine">' + html(v) + '</span>';
const navTitle = (t) => '<h3 class="subhead">' + html(t) + '</h3>';
const tip = (txt) => '<div class="hint">' + html(txt) + '</div>';
const per = (n, z) => (z ? ((n * 100) / z).toFixed(1) + '%' : '—');
function overview() {
  const m = data.metrics,
    titles = cards.filter((x) => x.title),
    n = new Set(titles.map((x) => x.title)).size;
  return (
    '<div class="evidenceStats">' +
    [
      [cards.length, '搜索商品'],
      [m.stores, '可辨店铺'],
      [m.topStore, '单店最多商品'],
      [titles.length - n, '同标题重复位'],
      [cards.filter((c) => c.via).length, '推广跳转域'],
    ]
      .map(([a, b]) => '<div><b>' + (cards.length ? a : '—') + '</b><span>' + b + '</span></div>')
      .join('') +
    '</div>' +
    textTable('进入条件|可回查的证据|如何决定', guide.market) +
    note('按店铺原名计数。店铺与品牌可能不一一对应。这批展示不能代表流量、市场规模或份额。')
  );
}
function reviewBands() {
  const rows = sample(state.scope),
    n = rows.length,
    by = keys.map((k) => rows.filter((r) => r.k === k).length);
  return (
    '<b>' +
    keys.map((k) => html(brands[k].name)).join(' · ') +
    '</b>　' +
    n +
    ' 条　/　未归类 ' +
    rows.filter((r) => !r.tags.length).length +
    ' 条　/　含追评 ' +
    rows.filter((r) => r.more).length +
    ' 条' +
    (by.some((n) => n < 5) ? '　小样本谨慎比较' : '')
  );
}
function setupPages() {
  page(0, 'start', '经营首页', '', '', front20(), '');
  page(
    0,
    'decision',
    '依据与取舍',
    '哪些证据会改变选择？',
    '下列判断基于完整归档。选择商品范围时，带有“联动”标志的图表会按选择复算。',
    p.decisions.map(([k, t]) => band(k, t)).join('') +
      band('本批限制', p.limit) +
      note('详情页可双列或三列对照，图片、规格和评价编号均可点开。'),
  );
  piece(
    'entry',
    '市场允许怎样的试验？',
    '先看竞争、样本来源和产品门槛，再判断本批最多能支持什么决定。',
    overview(),
  );
  piece(
    'audience',
    '买家在什么情况下需要它？',
    '围绕具体场景整理任务。以下为样本线索，目标人群规模和付费意愿均待验证。',
    textTable('使用场景|核心任务|顾虑与动机|依据和验证', guide.users),
  );
  piece(
    'structure',
    '哪些部件必须先拿到样品？',
    '区分商家描述、消费者反馈和工程验证。需测项不等于已测值。',
    textTable('部件|结构与证据|需测参数|开发约束|验收办法', guide.parts),
  );
  piece(
    'finance',
    '哪套配置值得投入？',
    '按每张支付单、一件货、人民币核算。仅选中价可带入，标价或空缺请自行核实。输入只在本机保存。',
    financeView(),
    '仍需核对税费、固定人工及现金流。单笔贡献不等于企业净利润。',
  );
  piece(
    'merch',
    '每一档价格用什么配置解释？',
    '只列样本中已核的选中价或明确标出的标价。方案与售卖表现均需验证。',
    tab(
      ['定位', '竞品参照', '陈列与试价', '限制和切换条件'],
      guide.merch.map(([t, k, a, b]) => [
        html(t),
        skus[k] ? priceItem(skus[k]) + '<div class="tiny">' + html(skus[k].label) + '</div>' : '待核',
        ref(a),
        ref(b),
      ]),
    ),
  );
  piece(
    'audit',
    '把分母、规格和原话放在一起',
    '用场景、年份、原始规格和关键词筛选。正反两栏按主题倾向呈现同一批记录，一条可以同时入两栏。',
    '<div class="live" id="auditControl"></div><div id="auditMain"></div><div class="onpaper" id="auditPrint"></div>',
    '年份未标的记录不会强行归入某年。场景由人工选取，未标记不等于不存在。点击主题条可回看匹配原文。',
  );
  piece(
    'keyword',
    '哪些词能让买家识别这款产品？',
    '按搜索标题逐商品匹配字面词，忽略大小写。同一商品一个词只算一次。点词查看商品。',
    keywordView(),
    '候选词和样本内覆盖不代表搜索量、推荐算法或转化率。',
  );
  piece(
    'preview',
    '放到同一屏还能看清卖点吗？',
    '用深读商品第一张主图和搜索卡字段模拟浏览。按原位次排序，不还原真实排名。',
    previewView(),
    '候选图片只留在当前浏览器内存，不上传，不写入报告。实测点击和成交需另做实验。',
  );
  piece(
    'diagnosis',
    '第一眼看到什么，缩小后丢掉什么？',
    '按主要视觉层次判断，不推断真实点击率。',
    '<div id="looks"></div>',
  );
  piece(
    'timeline',
    '用户要滑到哪里才看到答案？',
    '横轴按有效详情图等宽展示总长归一。点击色条打开整图，选择专题可逐款定位。',
    '<div id="flow"></div>',
    '百分比表示标注图片顶部的位置，不代表首次提及、浏览时长或实际到达率。每张图按主要任务归一。',
  );
  piece(
    'match',
    '同一项需求，竞品解决到哪一步？',
    '点击编号查看证据。单条反馈只说明这批样本有人提过，未核和不适用保留。',
    '<div id="fit"></div>',
  );
  piece(
    'priority',
    '优先补齐什么，暂缓什么？',
    '横向比较竞品满足度，纵向比较需求重要性。矩阵位置按完整项目研判，提及计数随所选商品更新。',
    '<div id="quadrants"></div>',
    '次数只作参考。低频的品控风险也可设为 P0。不同结构不强行互评。',
  );
  piece(
    'tests',
    '这批样品怎么验收？',
    '打样前先确定测试条件、重复次数和容许差异。下表是待执行的验证计划。',
    textTable('项目|对照与条件|记录指标|通过或暂停条件', guide.checks),
  );
  piece(
    'experiments',
    '怎样判断是否值得放量？',
    '试验顺序、流量、预算和最小有意义差异在投放前登记。每次只换一个主要因素。',
    textTable('试验|控制条件|主要指标|决策与保护条件', guide.experiments) +
      band('首轮目标', entry['下一步']),
  );
  const groups = [
    ['start', 'decision'],
    ['entry', 'market', 'position'],
    ['audience', 'needs', 'journey'],
    allKeys.map((k) => 'brand' + k),
    ['features', 'structure'],
    ['bridge', 'prices', 'finance'],
    [
      'audit',
      ...pages.map((x) => x.id).filter((i) => /^heat/.test(i)),
      'voices',
      'linkage',
      ...pages.map((x) => x.id).filter((i) => /^sensitivity/.test(i)),
    ],
    ['keyword', 'preview'],
    ['wall', 'diagnosis'],
    ['timeline', 'height', 'detail'],
    ['match', 'priority', 'gaps'],
    ['strategy', 'tests'],
    ['merch', 'shoot', 'story', 'experiments', 'actions'],
    [...pages.map((x) => x.id).filter((i) => /^tags/.test(i)), 'source'],
  ];
  setup19(groups);
  const order = groups.flat();
  for (const v of pages) {
    v.g = groups.findIndex((g) => g.includes(v.id));
    if (v.g < 0) throw Error('未配置章节 ' + v.id);
  }
  pages.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
function keywordView() {
  return (
    (cards.length
      ? '<div class="lex">' +
        words
          .map(
            ([g]) =>
              '<div><b>' +
              html(g) +
              '</b>' +
              data.metrics.terms
                .map(([group, t, n], i) =>
                  group === g
                    ? '<button data-word="' + i + '">' + html(t) + ' <b>' + n + '</b></button>'
                    : '',
                )
                .join('') +
              '</div>',
          )
          .join('') +
        '</div>' +
        note('仅统计本批 ' + cards.length + ' 个商品，零次也保留为候选。')
      : note('未提供搜索样本，不计算词频。')) +
    band('拟测标题', guide.title) +
    band('表达边界', guide.searchNote)
  );
}

let reviewMatches = [];
const currentRows = () => base19(state.scope);
function panelControls() {
  const list = base19('all');
  const labels = [...new Set(list.map((r) => r.sku).filter(Boolean))];
  const years = [...new Set(list.map((r) => r.year))].sort().reverse();
  const select = (id, t, vs) =>
    '<select id="' +
    id +
    '" aria-label="' +
    t +
    '">' +
    opts([['', t], ...vs.map((v) => [v, v])], '') +
    '</select>';
  return (
    '<div class="auditbar">' +
    select('aSpec', '所有规格', labels) +
    '<input type="search" id="aContains" maxlength="40" aria-label="规格包含" placeholder="规格包含…">' +
    select('aYear', '全部年份', years) +
    select('aSignal', '场景与动机', allTopics) +
    select('aTopic', '选择主题', names) +
    select('aMode', '全部记录', ['仅追评', '未归类', '有修订']) +
    '<details class="dateRange"><summary>日期范围</summary><div>只统计年月日完整的行<br><input type="date" id="aFrom" aria-label="起始日期"> 至 <input type="date" id="aTo" aria-label="结束日期"></div></details><input id="aTerm" aria-label="原文关键词" placeholder="原文关键词" maxlength="80" type="search"><button id="aReset">重置</button></div>'
  );
}
function auditRender(reset = false) {
  if (reset) $('#auditControl').innerHTML = panelControls();
  const term = $('#aTerm').value.trim(),
    scope = $('#aMode').value,
    topic = $('#aTopic').value,
    signal = $('#aSignal').value;
  const from = $('#aFrom').value,
    to = $('#aTo').value,
    skuText = $('#aContains').value.trim().toLowerCase();
  const inDate = (r) => {
    if (!from && !to) return true;
    const m = r.date.match(/^(20\d{2})[年.\/-](\d{1,2})[月.\/-](\d{1,2})/);
    if (!m) return false;
    const date = m[1] + '-' + two(m[2]) + '-' + two(m[3]);
    return (!from || date >= from) && (!to || date <= to);
  };
  const eligible = base19('all').filter(
    (r) =>
      accepts19(r) &&
      inDate(r) &&
      r.sku.toLowerCase().includes(skuText) &&
      (!$('#aSpec').value || $('#aSpec').value === r.sku) &&
      (!$('#aYear').value || $('#aYear').value === r.year) &&
      (!signal || r.signals.includes(signal)) &&
      (!topic || r.tags.includes(topic)) &&
      (!term || (r.body + ' ' + r.more).toLowerCase().includes(term.toLowerCase())) &&
      (!scope || (scope === '仅追评' ? r.more : scope === '未归类' ? r.audit : r.why)),
  );
  allowed19 = new Set(eligible.map((r) => r.key));
  const rows = sample(state.scope);
  reviewMatches = [rows, rows.filter((r) => r.audit), rows.filter((r) => r.more)];
  function stats(set) {
    return names
      .map((t, i) => [t, set.filter((r) => r.tags.includes(t)), i])
      .sort((a, b) => b[1].length - a[1].length);
  }
  const ranking = stats(rows),
    show = ranking.filter((r) => r[1].length).slice(0, 8);
  const twoSides = ['认可', '困扰'].map((s, i) => {
    const subset = rows.filter((r) => r.tags.some((t) => p.themes[t][0] === s));
    reviewMatches.push(subset);
    return (
      '<div class="voicebox ' +
      (i ? 'bad' : '') +
      '">' +
      modalButton('selection', 3 + i, s + '线索 ' + subset.length + ' 条') +
      subset
        .slice(0, 2)
        .map((r) => {
          let str = scope === '仅追评' ? r.more : r.body + (r.more ? ' / ' + r.more : '');
          const at = Math.max(0, str.toLowerCase().indexOf(term.toLowerCase()) - 18);
          return (
            '<p>' +
            ref('@' + r.key) +
            ' ' +
            (at ? '…' : '') +
            highlighted(str.slice(at, at + 105), term) +
            (str.length > at + 105 ? '…' : '') +
            '</p>'
          );
        })
        .join('') +
      '</div>'
    );
  });
  const audits = guide.signals;
  const info =
    (signal ? tip(audits[signal][0]) : '') +
    (from && to && from > to ? tip('起始日期需早于或等于结束日期。') : '');
  $('#auditMain').innerHTML =
    tip(
      '当前基数　' +
        keys.map(label).join('、') +
        '　·　' +
        scopes.find((x) => x[0] === state.scope)[1] +
        '　·　' +
        currentRows().length +
        ' 条',
    ) +
    '<div class="auditCounts">' +
    modalButton('selection', 0, '查看 ' + rows.length + ' 条匹配') +
    modalButton('selection', 1, reviewMatches[1].length + ' 条未归类') +
    modalButton('selection', 2, reviewMatches[2].length + ' 条含追评') +
    '</div>' +
    info +
    '<div class="twins">' +
    twoSides.join('') +
    '</div><div class="rankings">' +
    show
      .map(([t, set]) => {
        const n = reviewMatches.push(set) - 1;
        return (
          '<button class="rank" data-selection="' +
          n +
          '"><span>' +
          html(t) +
          '</span><i><b style="width:' +
          (100 * set.length) / Math.max(1, rows.length) +
          '%"></b></i><span>' +
          set.length +
          ' / ' +
          rows.length +
          '</span></button>'
        );
      })
      .join('') +
    '</div>' +
    (!show.length ? note('未命中主题，可点击上方记录查看原文。') : '');
  $('#auditPrint').innerHTML =
    tab(
      ['场景或动机', '线索说明', '入选样例数', '举例'],
      Object.entries(audits).map(([k, [why, ids]]) => [
        html(k),
        html(why),
        ids.length,
        ids
          .slice(0, 4)
          .map((id) => ref('@' + id))
          .join(' '),
      ]),
      'compact',
    ) + note('全批未归类 ' + data.metrics.unassigned + ' 条，二审说明保存在工作簿和 HTML。');
  repaint19(rows);
}
function refreshReviews() {
  auditRender(!$('#aSpec'));
}
function refreshLinked() {
  refreshTables();
  $$('.range').forEach((n) => (n.innerHTML = reviewBands()));

  if ($('#fit')) fitView();
}
function fitView() {
  const rs = sample(state.scope);
  const count = (t) =>
    t === '待核' ? '待核' : rs.filter((r) => r.tags.includes(t)).length + ' / ' + rs.length;
  $('#fit').innerHTML =
    tab(
      ['需求与提及数', ...keys.map(label)],
      guide.fit.map(([title, t, imp, cov, pr, why, ...cells]) => [
        html(title) + '<div class="tiny">' + html(t) + ' ' + count(t) + '</div>',
        ...keys.map((k) => ref(cells[allKeys.indexOf(k)])),
      ]),
      'matrix',
    ) +
    note(
      '数字按本批主题统计，含不同倾向和个体观察，不能解释为整体满意率。优先级需要结合后果与改进成本。',
    );
  const panel = (a, b, title) =>
    '<div><small>重要性 ' +
    a +
    '　/　满足度 ' +
    b +
    '</small><h3>' +
    title +
    '</h3>' +
    guide.fit
      .filter((r) => r[2] === a && r[3] === b)
      .map(
        ([n, t, imp, cov, pr, why]) =>
          '<p><b>' + html(pr + ' · ' + n) + '</b>　' + count(t) + '<br>' + ref(why) + '</p>',
      )
      .join('') +
    '</div>';
  const unsure = guide.fit.filter((r) => r[2] === '待核' || r[3] === '待核');
  $('#quadrants').innerHTML =
    '<div class="quads">' +
    panel('高', '低', '先验证差异') +
    panel('高', '高', '保住基础体验') +
    panel('低', '低', '小规模试验') +
    panel('低', '高', '暂缓投入') +
    '</div>' +
    (unsure.length ? note('尚未定位　' + unsure.map((x) => x[0]).join('、')) : '');
}

let candidate = '',
  pending = 0;
function previewView() {
  return (
    '<div class="live"><div class="actions"><label>展示方式 <select id="previewSize">' +
    opts(
      [
        ['phone', '手机双列'],
        ['wide', '电脑多列'],
        ['mini', '小缩略图'],
      ],
      'phone',
    ) +
    '</select></label><label><input type="checkbox" id="showTitle" checked> 标题</label><label><input type="checkbox" id="showPrice" checked> 价格</label></div>' +
    '<div class="droparea"><label class="pickFile">＋ 加入我的主图 <input id="candidate" type="file" accept="image/png,image/jpeg,image/webp"></label><input id="candTitle" maxlength="65" placeholder="候选标题" aria-label="候选标题"><input id="candPrice" type="number" min="0" placeholder="试价" aria-label="候选价格"><button id="discard">移除</button><span id="uploadStatus"></span></div><div id="listing"></div></div>' +
    '<div id="printListing" class="onpaper"></div>'
  );
}
function listPreview() {
  let a = keys.slice().sort((a, b) => (items[a].card?.n ?? Infinity) - (items[b].card?.n ?? Infinity));
  const preview = (k, print = false) => {
    const card = k ? items[k].card : null;
    const img = k ? photo(firstMain(k)) : '<img alt="本机候选图" src="' + candidate + '">';
    const title = k ? card?.title || items[k].title : $('#candTitle').value || '我的候选图';
    const money = k ? card?.price : $('#candPrice').valueAsNumber;
    return (
      '<div class="product ' +
      (k ? '' : 'trial') +
      '">' +
      img +
      '<small>' +
      html(k ? label(k) + (card ? ' · #' + card.n : ' · 无搜索卡') : '仅本机预览') +
      '</small>' +
      (print || $('#showTitle').checked ? '<p>' + html(title) + '</p>' : '') +
      (print || $('#showPrice').checked
        ? '<b>' + fmt(money >= 0 ? money : null) + '</b> ' + fine(card?.tag || '')
        : '') +
      '</div>'
    );
  };
  $('#printListing').innerHTML =
    '<div class="shelf">' +
    a.map((k) => preview(k, true)).join('') +
    '</div>' +
    note('按归档位次展示。不同价签与默认选项不可直接比较。');
  if (candidate) a.splice(1, 0, '');
  $('#listing').innerHTML =
    '<div class="shelf ' + $('#previewSize').value + '">' + a.map((k) => preview(k)).join('') + '</div>';
  loadPhotos($('#preview'));
}
async function upload(input) {
  const file = input.files[0];
  if (!file) return;
  const turn = ++pending;
  try {
    if (!['image/webp', 'image/png', 'image/jpeg'].includes(file.type) || file.size > 12 * 1024 * 1024)
      throw Error();
    const raw = await new Promise((yes, no) => {
      let f = new FileReader();
      f.onerror = no;
      f.onload = () => yes(f.result);
      f.readAsDataURL(file);
    });
    const image = new Image();
    image.src = raw;
    await image.decode();
    if (turn !== pending) return;
    candidate = raw;
    $('#uploadStatus').textContent = '仅在本页预览';
    listPreview();
  } catch {
    if (turn === pending) $('#uploadStatus').textContent = '请选择可读取的 PNG、JPEG 或 WebP，最大 12 MB';
  }
}
function timeline(topic = '') {
  const topics = [...new Set(Object.values(guide.nodes))];
  const points = keys
    .map((k) => {
      const all = details(k),
        tags = all.filter((x) => guide.nodes[x.key] && (!topic || guide.nodes[x.key] === topic));
      return (
        '<div class="pathrow"><b>' +
        html(label(k)) +
        '</b><div class="track18">' +
        all
          .map((i) => {
            const name = brands[k].detail[i.key],
              note = guide.nodes[i.key];
            const attr = html(i.key + ' ' + (note || name) + ' ' + i.start.toFixed(1) + '%');
            return (
              '<button class="c' +
              phases.indexOf(name) +
              (topic && topic !== note ? ' faded' : '') +
              '" style="flex:0 0 ' +
              i.span +
              '%" data-img="' +
              i.key +
              '" title="' +
              attr +
              '" aria-label="' +
              attr +
              '"></button>'
            );
          })
          .join('') +
        '</div><div class="pathchips">' +
        (tags
          .map(
            (i) =>
              '<button data-img="' +
              i.key +
              '">' +
              html(guide.nodes[i.key]) +
              '　' +
              i.start.toFixed(1) +
              '% · ' +
              i.key +
              '</button>',
          )
          .join('') || '本款未标此专题') +
        '</div></div>'
      );
    })
    .join('');
  $('#flow').innerHTML =
    '<div class="legend">' +
    legend +
    '<select class="live" id="topic" aria-label="图片专题">' +
    opts([['', '全部专题'], ...topics.map((t) => [t, t])], topic) +
    '</select></div><div class="axis18"><span>0%</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>' +
    points;
}
function isDynamic(id) {
  return dynamic.has(id) || /^(heat|sensitivity|brand)/.test(id);
}
function scopePanel() {
  $('#scopePanel').innerHTML =
    '<div class="bar"><strong>选择比较范围</strong><button data-close="scopePanel" aria-label="关闭">×</button></div><div class="scopeBody"><h3>按任务</h3><div class="actions">' +
    groups.map(([t, g], i) => modalButton('preset', i, t + ' · ' + g.join(''))).join('') +
    '</div><h3>精确规格组</h3><div class="actions">' +
    packButtons() +
    '</div><h3>自选商品</h3>' +
    allKeys
      .map(
        (k) =>
          '<label><input type="checkbox" value="' +
          k +
          '" ' +
          (keys.includes(k) ? 'checked' : '') +
          '> ' +
          html(label(k)) +
          '　' +
          fine(brands[k].segment) +
          '</label>',
      )
      .join('') +
    note('联动图表按所选商品重算。市场搜索、固定方案和证据库保留原批次。打印始终使用完整批次。') +
    '<div class="actions"><button id="applyScope">应用选择</button><span id="warn"></span></div></div>';
  $('#scopePanel').showModal();
}
let role = 0,
  paperState = null;
function displayRoles(next) {
  role = next;
  const menu = roles[role][1],
    nav = $$('#toc a');
  $$('#workbar [data-role]').forEach((x) => x.setAttribute('aria-pressed', +x.dataset.role === role));
  $('#roleMobile').value = role;
  $('#quick19').textContent = role === 1 ? '展开全文' : '首页速览';
  for (const [i, v] of pages.entries()) {
    const skip =
      (role === 5 &&
        !['start', 'center20', 'market20', 'route20', 'motives20', 'risk20', 'prd20', 'learn20'].includes(
          v.id,
        )) ||
      (menu && !menu.includes(v.g) && v.id !== 'start') ||
      (v.id.startsWith('brand') && !keys.includes(v.id.slice(-1)));
    $('#' + v.id).hidden = !!skip;
    nav[i].hidden = role === 1 ? v.id.startsWith('brand') && !keys.includes(v.id.slice(-1)) : !!skip;
  }
  for (const group of $$('#toc > div')) {
    let x = group.nextElementSibling;
    while (x?.tagName === 'A' && x.hidden) x = x.nextElementSibling;
    group.hidden = !(x && x.tagName === 'A');
  }
  previous = -1;
  spy();
}
function choose(group, doJump = true, pack = -1) {
  if (!group.length) {
    $('#warn').textContent = '至少选一款商品';
    return;
  }
  const dest = pages[previous]?.id || 'start',
    prior = $('#' + dest).getBoundingClientRect().top;
  keys.splice(0, keys.length, ...allKeys.filter((k) => group.includes(k)));
  selected19 = pack;
  $('#auditControl').innerHTML = panelControls();
  dkeys.splice(0, dkeys.length, ...allDetails.filter((k) => keys.includes(k)));
  selected = [
    ...new Set([...(best ? [best[1][0], best[2][0]] : []), ...dkeys].filter((k) => dkeys.includes(k))),
  ].slice(0, 2);
  $('#compare').textContent =
    (keys.length === allKeys.length ? '全部 ' + keys.length + ' 款' : '对比 ' + keys.join(' · ')) + ' ▾';
  $('#scopePanel').close();
  const enabled = (k) => keys.includes(k);
  const all = keys.length === allKeys.length;
  for (const selector of [
    '#features .lineup>div',
    '#bridge tbody tr',
    '#height .stack',
    '#height tbody tr',
  ]) {
    $$(selector).forEach((el, i) => (el.hidden = !enabled(allKeys[i])));
  }
  for (const row of $$('#features tr'))
    [...row.cells].forEach((c, i) => {
      if (i) c.hidden = !enabled(allKeys[i - 1]);
    });
  const hasPair = (i) => p.pairs[i].slice(1, 3).every(activeSku);
  for (const sel of ['#prices .pair', '#linkage tbody tr'])
    $$(sel).forEach((el, i) => (el.hidden = !hasPair(i)));
  for (const sel of ['#prices', '#linkage']) {
    const x = $(sel + ' .noPairs');
    if (x) x.hidden = p.pairs.some((_, i) => hasPair(i));
  }
  $$('#voices .voices>div').forEach((el, i) => (el.hidden = !enabled(p.voices[i][1][0])));
  $('#voices .noPairs').hidden = p.voices.some((v) => enabled(v[1][0]));
  $$('#position .dotline').forEach((el) => (el.hidden = !enabled(el.hash.slice(-1))));
  $$('#position .lane').forEach((el) => (el.hidden = !el.querySelector('.dotline:not([hidden])')));
  $$('.fullNote,#prices .band,#position .band,#bridge .band,#height .band,#wall .band').forEach(
    (x) => (x.hidden = !all),
  );
  $('#looks').innerHTML = tab(
    ['商品', '主体与层次', '色彩与文案', '利益与证据', '缩略图风险', '对照方案'],
    keys.map((k) => [html(label(k)), ...guide.looks[k].map(ref)]),
    'compact looks',
  );
  refreshReviews();
  change('tile', state.tile);
  listPreview();
  timeline();
  ribbons();
  pin19(true);
  displayRoles(role);
  if (doJump) {
    let next = $('#' + dest);
    if (next.hidden) next = $('#start');
    window.scrollBy(0, next.getBoundingClientRect().top - Math.min(125, Math.max(prior, 0)));
  }
}
function preparePaper() {
  paperState = {
    who: keys.slice(),
    pack: selected19,
    role,
    chosen: selected.slice(),
    peer: peer20,
    pinned: $$('#pinBar input:checked').map((x) => x.value),
    topic: $('#topic')?.value || '',
    audit: $$('#auditControl input,#auditControl select').map((x) => [x.id, x.value]),
  };
  displayRoles(0);
  choose(allKeys, false);
}
function restorePaper() {
  if (!paperState) return;
  const s = paperState;
  paperState = null;
  choose(s.who, false, s.pack);
  peer20 = s.peer;
  displayRoles(s.role);
  selected = s.chosen;
  ribbons();
  timeline(s.topic);
  for (const x of $$('#pinBar input')) x.checked = s.pinned.includes(x.value);
  for (const [id, val] of s.audit) $('#' + id).value = val;
  auditRender();
}

const personalKey = 'ecr:v20:' + data.snapshot + ':';
function readPref(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(personalKey + key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function writePref(key, val) {
  try {
    localStorage.setItem(personalKey + key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}
let savedIds = readPref('saved', []),
  lastRead = readPref('last', '');
if (!Array.isArray(savedIds)) savedIds = [];
function saveLocation(id) {
  if (!document.body.classList.contains('printing') && !paperState) writePref('last', id);
}
function markSaved() {
  $$('[data-save]').forEach((x) => {
    x.textContent = savedIds.includes(x.dataset.save) ? '★ 已收藏' : '☆ 收藏';
  });
  $('#saved').textContent = '收藏 ' + savedIds.length;
}
function openSaved() {
  $('#scopePanel').innerHTML =
    '<div class="bar"><strong>本机收藏</strong><button data-close="scopePanel">×</button></div><div class="scopeBody">' +
    (pages
      .filter((v) => savedIds.includes(v.id))
      .map((v) => modalButton('goto', v.id, v.nav))
      .join(' ') || '在章节标题旁点击收藏。') +
    note('浏览器支持本地存储时可保留收藏和上次阅读章节。成本输入、候选图不会保存。') +
    '</div>';
  $('#scopePanel').showModal();
}
function reveal(id) {
  document.body.classList.remove('open');
  if (!pages.some((x) => x.id === id)) return;
  if ($('#' + id).hidden) {
    displayRoles(0);
    if ($('#' + id).hidden) choose(allKeys, false);
  }
  $('#' + id).scrollIntoView({ block: 'start' });
}
function moduleText(id) {
  const node = $('#' + id);
  const lines = [
    p.category + ' · ' + pages.find((v) => v.id === id).nav,
    'V2.0.5　' + p.period + '　当前比较 ' + keys.map(label).join('、'),
  ];
  if (isDynamic(id)) lines.push(summary19());
  for (let child of node.querySelector('.inside').children) {
    if (child.matches('.folio,.modops,.controls,.onpaper,#auditControl') || child.hidden) continue;
    if (child.innerText?.trim()) lines.push(child.innerText.trim());
  }
  if (id === 'finance')
    for (let i = 0; i < 3; i++)
      lines.push(
        scenario[i] +
          '　' +
          costs.map((k, j) => k + ' ' + ($('#m' + i + '-' + j).value || '未填')).join(' / '),
      );
  return lines.join('\n\n');
}
function exportModule(id) {
  const blob = new Blob(['\uFEFF' + moduleText(id)], { type: 'text/plain;charset=utf-8' });
  let a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = p.category + '-' + pages.find((v) => v.id === id).nav + '.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
async function copyText(id, btn) {
  const content = moduleText(id);
  try {
    await navigator.clipboard.writeText(content);
    btn.textContent = '复制成功';
    setTimeout(() => (btn.textContent = '复制'), 1500);
  } catch {
    $('#scopePanel').innerHTML =
      '<div class="bar"><strong>手动复制</strong><button data-close="scopePanel">×</button></div><textarea aria-label="当前内容"></textarea>';
    let t = $('#scopePanel textarea');
    t.value = content;
    $('#scopePanel').showModal();
    t.select();
  }
}
function activate() {
  $('#workbar').innerHTML =
    '<div id="desks">' +
    roles.map(([name], i) => modalButton('role', i, name)).join('') +
    '</div><select id="roleMobile" aria-label="角色">' +
    opts(
      roles.map(([t], i) => [String(i), t]),
      '0',
    ) +
    '</select><button id="compare"></button><button id="saved">收藏</button>' +
    (pages.some((v) => v.id === lastRead && lastRead !== 'start')
      ? '<button id="resume" title="返回上次阅读章节">续读</button>'
      : '');
  for (const v of pages) {
    const bar = $('#' + v.id + ' .folio');
    bar.insertAdjacentHTML(
      'beforeend',
      '<div class="modops live">' +
        (isDynamic(v.id) ? '<span class="scopetag"></span>' : fine('全批次')) +
        modalButton('save', v.id, '☆ 收藏') +
        modalButton('copy', v.id, '复制') +
        modalButton('export', v.id, '导出') +
        '</div>',
    );
  }
  for (const tag of ['prices', 'linkage', 'voices'])
    $('#' + tag + ' .lead')?.insertAdjacentHTML(
      'afterend',
      '<div hidden class="noPairs hint">当前组合没有已核实的对应内容，请切换比较范围。</div>',
    );
  for (const table of $$('.sheet table:not(.matrix,.heatmap,.heightTable,.definitions)')) {
    table.classList.add('fold');
    table
      .querySelectorAll('tbody tr')
      .forEach((row) =>
        [...row.cells].forEach((td, i) => (td.dataset.label = table.rows[0].cells[i]?.textContent || '')),
      );
  }
  markSaved();
  bind19();
  bind20();
  choose(allKeys, false);
  if (!location.hash) displayRoles(1);
  if (location.hash && pages.some((v) => '#' + v.id === location.hash))
    requestAnimationFrame(() => reveal(location.hash.slice(1)));
  document.addEventListener('input', (e) => {
    const a = e.target;
    if (a.closest('.calc18')) compute();
    if (a.closest('#auditControl') && a.id !== 'aReset') auditRender();
    if (['candTitle', 'candPrice', 'showTitle', 'showPrice', 'previewSize'].includes(a.id)) listPreview();
  });
  document.addEventListener('change', (e) => {
    let a = e.target;
    if (a.id === 'topic') timeline(a.value);
    if (a.id === 'candidate') upload(a);
    if (a.id === 'roleMobile') {
      displayRoles(+a.value);
      reveal('start');
    }
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a,button');
    if (!a) return;
    const x = a.dataset;
    if (a.tagName === 'A' && a.hash && pages.some((v) => v.id === a.hash.slice(1)) && $(a.hash).hidden) {
      e.preventDefault();
      reveal(a.hash.slice(1));
    }
    if (a.id === 'compare') scopePanel();
    if (x.preset !== undefined) choose(groups[+x.preset][1]);
    if (a.id === 'applyScope') choose($$('#scopePanel input:checked').map((c) => c.value));
    if (x.role !== undefined) {
      displayRoles(+x.role);
      reveal('start');
    }
    if (a.id === 'saved') openSaved();
    if (a.id === 'resume') reveal(lastRead);
    if (x.goto) {
      $('#scopePanel').close();
      reveal(x.goto);
    }
    if (x.save) {
      const id = x.save;
      savedIds = savedIds.includes(id) ? savedIds.filter((t) => t !== id) : [...savedIds, id];
      if (!writePref('saved', savedIds)) a.title = '仅本次打开有效';
      markSaved();
    }
    if (x.copy) copyText(x.copy, a);
    if (x.export) exportModule(x.export);
    if (a.id === 'clearCost') {
      $$('.calc18 input,.calc18 select').forEach((x) => (x.value = ''));
      persist19();
      compute();
    }
    if (a.id === 'discard') {
      candidate = '';
      pending++;
      $('#candidate').value = '';
      $('#uploadStatus').textContent = '';
      listPreview();
    }
    if (a.id === 'aReset') auditRender(true);
    if (x.selection !== undefined) {
      openLib('reviews', '', '', reviewMatches[+x.selection], a.innerText);
      if ($('#aTerm').value.trim()) {
        $('#filter').value = $('#aTerm').value.trim();
        filter();
      }
    }
    if (x.word !== undefined) {
      let [, t, , ids] = data.metrics.terms[+x.word];
      openLib(
        'market',
        '',
        '',
        cards.filter((c) => ids.includes(c.n)),
        t + ' · 标题包含',
      );
    }
  });
}
