'use strict';
const $ = (selector) => document.querySelector(selector),
  $$ = (selector) => [...document.querySelectorAll(selector)];
const data = JSON.parse($('#archive').textContent);
const { plan: p, items, skus, photos, reviews, cards, cut } = data,
  brands = p.brands,
  keys = Object.keys(items),
  prices = Object.values(skus);
const good = reviews.filter((r) => !r.exclude),
  images = Object.values(photos),
  base = keys.map((k) => skus[brands[k].primary]).filter(Boolean);
const label = (k) => k + '　' + brands[k].name,
  two = (n) => String(n).padStart(2, '0');
const html = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const fmt = (v) => (Number.isFinite(v) ? '¥' + v.toFixed(2) : '待核');
const allPhotos = (k, kind) => images.filter((a) => a.k === k && a.kind === kind);
function ref(t) {
  return html(t).replace(
    /@([A-Z](?:-[MD]\d{2,}|X?\d+)|#\d+)(?!\d)/g,
    (_, id) => '<button class="ref" data-ref="' + id + '">' + id + '</button>',
  );
}
const block = (t, v) => '<div class="block"><h3>' + ref(t) + '</h3><p>' + ref(v) + '</p></div>';
const note = (s) => '<p class="note">' + ref(s) + '</p>';
const band = (t, v) =>
  '<div class="band"><strong>' + html(t) + '</strong><div>' + ref(v) + '</div></div>';
const grid = (v, cl = '') =>
  '<div class="grid ' +
  cl +
  '" style="--n:' +
  v.length +
  '">' +
  v.map((x) => '<div>' + x + '</div>').join('') +
  '</div>';
const tab = (head, rows, cl = '') =>
  '<div class="scroll"><table class="' +
  cl +
  '"><thead><tr>' +
  head.map((x) => '<th>' + html(x) + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows.map((row) => '<tr>' + row.map((x) => '<td>' + x + '</td>').join('') + '</tr>').join('') +
  '</tbody></table></div>';
const textTable = (heads, rows) =>
  tab(
    heads.split('|'),
    rows.map((x) => x.map(ref)),
  );
const button = (what, lab, k = '', q = '') =>
  '<button class="link" data-lib="' +
  what +
  '" data-brand="' +
  k +
  '" data-key="' +
  html(q) +
  '">' +
  html(lab) +
  ' ↗</button>';
function photo(id, cap = '', style = '') {
  if (!photos[id]) return '<div class="blank">暂无此图</div>';
  return (
    '<figure class="' +
    style +
    '"><button class="pic" data-img="' +
    id +
    '" aria-label="查看 ' +
    id +
    ' 原图"><img data-src="' +
    id +
    '" alt="' +
    id +
    '" loading="lazy"></button><figcaption><b>' +
    id +
    '</b> ' +
    html(cap) +
    '</figcaption></figure>'
  );
}
function loadPhotos(root) {
  for (const i of root.querySelectorAll('img[data-src]')) {
    i.src = photos[i.dataset.src].src;
    i.removeAttribute('data-src');
  }
}
const opts = (vals, current) =>
  vals
    .map(
      ([k, v]) =>
        '<option value="' +
        html(k) +
        '"' +
        (k === current ? ' selected' : '') +
        '>' +
        html(v) +
        '</option>',
    )
    .join('');
const controls = (name, arr, current = arr[0][0]) =>
  '<div class="controls live">' +
  arr
    .map(
      ([v, t]) =>
        '<button data-group="' +
        name +
        '" data-val="' +
        html(v) +
        '" aria-pressed="' +
        (current === v) +
        '">' +
        html(t) +
        '</button>',
    )
    .join('') +
  '</div>';
const priceItem = (s) => ref('@' + s.key) + ' <b>' + fmt(s.amount) + '</b> ' + html(s.basis);
const quick = (text, id) => '<a class="link" href="#' + id + '">' + html(text) + ' →</a>';
const chapters = !p.decision ? [
  '选款结论',
  '市场与定位',
  '产品与价格',
  '逐款拆解',
  '买家与需求',
  '主图研究',
  '详情页对照',
  '视觉策划',
  '机会与验证',
  '样本与边界',
] : [
  '经营决策',
  '市场竞争',
  '消费者洞察',
  '竞品档案',
  '产品工程',
  '价格与盈利',
  '用户评价',
  '流量与运营',
  '主图研究',
  '详情页研究',
  '产品机会',
  '新品开发',
  '上市策划',
  '证据中心',
];
const pages = [],
  allKeys = keys.slice(),
  guide = p.decision;
function page(g, id, nav, h, lead, body, foot = '') {
  pages.push({ g, id, nav, h, lead, body, foot });
}
function front() {
  const count = images.filter((i) => i.kind === '主图').length;
  return (
    '<div class="heading"><div class="intro"><div class="eyebrow">' +
    html(p.channel) +
    '　 /　 ' +
    html(p.period) +
    '</div><h1>' +
    html(p.category) +
    '</h1><div class="subtitle">' +
    (data.checkpoint.protected ? '阶段研究 · 采集暂停' : '深度竞品研究') +
    '</div><div class="line"></div><h2>' +
    html(p.headline || '选款建议') +
    '</h2><p>' +
    ref(p.hypothesis) +
    '</p></div><div class="hero">' +
    photo(p.hero) +
    '</div></div>' +
    '<div class="numbers">' +
    [
      [cards.length || '—', '搜索商品'],
      [keys.length, '深读商品'],
      [good.length + ' / ' + reviews.length, '纳入 / 原始评价'],
      [count + ' + ' + (images.length - count), '主图 + 详情'],
    ]
      .map((x) => '<div><b>' + x[0] + '</b><span>' + x[1] + '</span></div>')
      .join('') +
    '</div>' +
    '<div class="moves">' +
    p.decisions.map(([t, v], i) => '<div><em>0' + (i + 1) + '</em>' + block(t, v) + '</div>').join('') +
    '</div>' +
    '<div class="shortcuts live">' +
    quick('看价格', 'prices') +
    quick('看用户', 'heat') +
    quick('看图片', 'wall') +
    (p.strategies.length ? quick('看策略', 'strategy') : '') +
    '</div>'
  );
}
if (!guide) page(0, 'start', '选款结论', '', '', front(), p.limit);
function median(rows) {
  let a = rows
      .map((r) => r.price)
      .filter(Number.isFinite)
      .sort((a, b) => a - b),
    n = a.length;
  return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : null;
}
const modes = [
  ['all', '全部商品'],
  ['organic', '移除推广跳转域'],
  ['first', '移除首单价'],
  ['unique', '同标题留首次'],
];
function selectedMarket(mode) {
  const titles = new Set();
  return cards.filter((r) => {
    if (mode === 'organic') return !r.via;
    if (mode === 'first') return !(r.tag || '').includes('首单');
    if (mode === 'unique' && r.title) {
      if (titles.has(r.title)) return false;
      titles.add(r.title);
    }
    return true;
  });
}
const bands = Array.from(new Set([...data.bands, ...cards.map((r) => r.band || '未分组')]));
function market(mode) {
  let xs = selectedMarket(mode),
    n = Math.max(1, ...bands.map((b) => cards.filter((r) => (r.band || '未分组') === b).length));
  let bars = bands
    .map((b) => {
      let a = xs.filter((i) => (i.band || '未分组') === b);
      return (
        '<button data-band="' +
        html(b) +
        '" class="marketrow"><span>' +
        html(b) +
        '</span><span class="track"><i style="width:' +
        (100 * a.length) / n +
        '%"></i></span><b>' +
        a.length +
        '</b><small>' +
        a.filter((x) => x.lower >= 10000).length +
        '</small></button>'
      );
    })
    .join('');
  return grid(
    [
      '<div class="marketrow"><small>价格带 · 元</small><small>商品数量</small><small>件</small><small>万人+</small></div>' +
        bars +
        note('点击价格带查看当组卡片。末列为标注至少万人付款的商品数，推广域仅作来源提示。'),
      '<div class="metric"><label>当前展示价中位数</label><strong id="med">' +
        fmt(median(xs)) +
        '</strong><p>' +
        xs.length +
        ' 个商品　·　' +
        xs.filter((x) => Number.isFinite(x.price)).length +
        ' 个有效价格</p></div>' +
        '<div class="mini">' +
        modes
          .map(
            ([id, t]) =>
              '<div><span>' + t + '</span><b>' + fmt(median(selectedMarket(id))) + '</b></div>',
          )
          .join('') +
        '</div>',
    ],
    'marketgrid',
  );
}
if (cards.length)
  page(
    1,
    'market',
    '价格分布',
    '换一批搜索结果，价格判断还成立吗？',
    '按商品 ID 保留搜索卡原序。切换口径，比较价格带与中位数。',
    controls('market', modes) +
      '<div id="marketplot">' +
      market('all') +
      '</div>' +
      band('原样本研究', p.market),
    data.at + '　/　付款标签取显示下限，不能换算成份额或规格销量。',
  );
function positioning() {
  const segs = [...new Set(keys.map((k) => brands[k].segment))],
    mx = Math.max(1, ...base.map((s) => s.amount)),
    log = mx / Math.max(0.01, Math.min(...base.map((s) => s.amount))) > 8;
  const scale = (x) => (log ? Math.log1p(x) / Math.log1p(mx) : x / mx);
  return (
    '<div class="map">' +
    segs
      .map((s) => {
        let found = keys.filter((k) => brands[k].segment === s);
        return (
          '<div class="lane"><strong>' +
          html(s) +
          '</strong><div>' +
          found
            .map((k) => {
              let price = skus[brands[k].primary],
                pos = price ? scale(price.amount) : 0;
              return (
                '<a href="#brand' +
                k +
                '" class="dotline" style="--pos:' +
                pos * 100 +
                '%"><i></i><span class="dot ' +
                (pos > 0.53 ? 'left' : '') +
                '"><b>' +
                k +
                '</b><span>' +
                html(brands[k].name) +
                ' ' +
                (price ? fmt(price.amount) + ' · ' + price.basis : '待核') +
                '</span></span></a>'
              );
            })
            .join('') +
          '</div></div>'
        );
      })
      .join('') +
    '</div>' +
    note(
      (log ? '横轴使用 log(1+价格) 压缩高价间距，' : '横轴从零到所选规格最高价，') +
        '点位用于识别购买任务。代表价均为单个选项，跨口径不算价差。点击定位点查看商品。',
    )
  );
}
page(
  1,
  'position',
  '定位地图',
  '谁在争夺同一笔预算？',
  '按购买任务分组，代表规格由研究者指定。上下位置只作分组，不代表优劣。',
  positioning() + band('竞争关系', p.comparison),
);
page(
  2,
  'features',
  '功能矩阵',
  '把功能放回使用场景',
  '“未核”代表证据不足，不等于缺少该功能。图号可打开原图。',
  '<div class="lineup">' +
    keys
      .map(
        (k) =>
          '<div>' +
          photo(allPhotos(k, '主图')[0]?.key, brands[k].name) +
          quick(brands[k].role, 'brand' + k) +
          '</div>',
      )
      .join('') +
    '</div>' +
    tab(
      ['维度', ...keys.map(label)],
      p.axes.map((axis, i) => [html(axis), ...keys.map((k) => ref(brands[k].features[i]))]),
      'matrix',
    ),
  '材料、性能与营销用语按商家页面记录。部件范围及真实表现仍需核实。',
);
function bridge() {
  return tab(
    ['商品', '搜索展示', '详情或扩展概览', '代表选项', '各选项的口径'],
    keys.map((k) => {
      const a = items[k],
        c = a.card,
        s = skus[brands[k].primary],
        qs = prices.filter((x) => x.k === k);
      return [
        html(label(k)),
        c ? ref('@#' + c.n) + ' ' + fmt(c.price) + '<br>' + html(c.tag) : '无搜索记录',
        html(a.display || '无概览'),
        s ? priceItem(s) + '<div class="tiny">' + html(s.label) + '</div>' : '待核',
        ['选中价', '标价', '排除', '待核']
          .map((t) => [t, qs.filter((x) => x.basis === t).length])
          .filter((a) => a[1])
          .map(([t, n]) => t + ' ' + n)
          .join(' / ') +
          '<br>' +
          button('sku', '查看选项', k),
      ];
    }),
    'bridge',
  );
}
page(
  2,
  'bridge',
  '价格来源',
  '搜索价能买到哪一款？',
  '沿着同一商品 ID 核对搜索展示、页面起价和代表选项。选择一个编号即可回到记录。',
  bridge() +
    band(
      '核价范围',
      keys.filter((k) => items[k].selected).length +
        ' / ' +
        keys.length +
        ' 款有选中价格。页面价签、优惠条件、购买单位和时间可能不同。请核对完整的选项与实收条件，再讨论跟价。',
    ),
  '金额以采集时页面为准。标价仅供定位，排除项不纳入比价。没有结算凭据，不估算到手价。',
);
function priceChart() {
  if (!p.pairs.length) return note('缺少可验证的同口径组合，暂不计算价差。');

  return p.pairs
    .map(([t, l, r, kind, v]) => {
      let a = skus[l],
        b = skus[r],
        top = Math.max(a.amount, b.amount, 0.01),
        delta = b.amount - a.amount;
      return (
        '<div class="pair"><div><small>' +
        html(kind) +
        ' · ' +
        a.basis +
        '</small><h3>' +
        html(t) +
        '</h3></div><div>' +
        [a, b]
          .map(
            (x) =>
              '<button data-ref="' +
              x.key +
              '" class="meter"><b>' +
              x.key +
              '</b><i><em style="width:' +
              (100 * x.amount) / top +
              '%"></em></i><span>' +
              fmt(x.amount) +
              '</span></button>',
          )
          .join('') +
        '</div><div><strong>' +
        (delta > 0 ? '+' : '') +
        delta.toFixed(2) +
        ' 元</strong><small>　' +
        (a.amount > 0
          ? (delta > 0 ? '+' : '') + ((delta * 100) / a.amount).toFixed(1) + '%'
          : '基准为零') +
        '</small><p>' +
        ref(v) +
        '</p></div></div>'
      );
    })
    .join('');
}
page(
  2,
  'prices',
  '同档与配置',
  '一项变化，值多少钱？',
  '点击任一价格条查看选项全名与记录时间。价差用下行减上行，每对从零至组内最高价，百分比以上行为基准。',
  priceChart() + band('价格判断', p.priceNote) + button('sku', '查看全部规格'),
  '同档表示近似配置。结构对照仍有多处变化。价差无法直接解释成本、利润和支付意愿。',
);
const matching = (q) => good.filter((r) => r.k === q.k && r.sku && r.sku === q.label);
function profile(k) {
  const b = brands[k],
    it = items[k],
    s = skus[b.primary],
    mains = allPhotos(k, '主图'),
    hits = s ? matching(s) : [];
  const hero =
    photo(mains[0]?.key, b.main[mains[0]?.key], 'profilepic') +
    '<div class="anchors">' +
    b.anchors.map((id) => photo(id, b.detail[id])).join('') +
    '</div>';
  const card = it.card,
    meta = card
      ? '第 ' + card.n + ' 位 · ' + fmt(card.price) + ' ' + html(card.tag) + ' · ' + html(card.pay)
      : '无对应搜索记录';
  const intro =
    '<div class="meta"><div><small>搜索卡</small><p>' +
    meta +
    '</p></div><div><small>代表选项</small><p>' +
    (s ? priceItem(s) : '待核') +
    '</p></div><div><small>纳入 / 原始评价</small><p>' +
    good.filter((r) => r.k === k).length +
    ' / ' +
    it.raw +
    '</p></div></div>';
  return (
    intro +
    grid(
      [
        hero,
        block('页面与价格', b.proof) +
          block('限制与反例', b.counter) +
          block('下一次试验', b.action) +
          '<div class="actions">' +
          button('image', '图集', k) +
          button('sku', '价格', k) +
          button('reviews', '评价', k) +
          '</div>',
      ],
      'profile',
    ) +
    (s
      ? band(
          '同名规格',
          s.label +
            '　·　完全同名的纳入评价 ' +
            hits.length +
            ' 条。' +
            (hits.length < 5 ? '反馈较少，不能代表整款。' : '仅以文字匹配，不推断销量。'),
        ) +
        '<div class="live">' +
        button('reviews', '只看这 ' + hits.length + ' 条', k, '=' + s.key) +
        '</div>'
      : '')
  );
}
for (let k of keys)
  page(
    3,
    'brand' + k,
    label(k),
    brands[k].name + '｜' + brands[k].focus,
    items[k].shop + '　/　' + items[k].id + '　·　' + brands[k].segment,
    profile(k),
    items[k].source +
      '　/　' +
      items[k].at +
      '　·　' +
      ((items[k].issues || []).join('，') || '选中价仅代表页面记录。'),
  );

const scopes = [
  ['all', '全部纳入'],
  ['window', '每款前 ' + cut + ' 条再排除'],
  ['unique', '同规格同文留首条'],
];
let allowed19 = null;
const sample = (mode) => base19(mode).filter((r) => !allowed19 || allowed19.has(r.key));
const base19 = (mode) =>
  good.filter(
    (r) =>
      keys.includes(r.k) && (mode === 'window' ? r.n <= cut : mode === 'unique' ? !r.duplicate : true),
  );
let state = { market: 'all', scope: 'all', scale: 'pct', tile: 'all' };
const names = Object.keys(p.themes),
  sides = ['认可', '困扰', '期待', '观察'];
function heat(offset = 0) {
  const rs = sample(state.scope),
    groups = [...keys, '总计'].map((k) => (k === '总计' ? rs : rs.filter((r) => r.k === k)));
  return tab(
    [
      '主题 / 分母',
      ...[...keys.map((k) => brands[k].name), '合并'].map((x, i) => x + ' · ' + groups[i].length),
    ],
    names.slice(offset, offset + 12).map((t, j0) => {
      const i = j0 + offset;
      let sign = p.themes[t][0];
      return [
        '<small class="sign s' + sides.indexOf(sign) + '">' + html(sign) + '</small> ' + html(t),
        ...groups.map((g, j) => {
          if (!g.length) return '—';
          const n = g.filter((r) => r.tags.includes(t)).length,
            pct = n / g.length;
          return (
            '<button data-hit="' +
            i +
            '" data-k="' +
            (keys[j] || '') +
            '" title="查看 ' +
            n +
            ' / ' +
            g.length +
            ' 条" class="hit s' +
            sides.indexOf(sign) +
            '" style="--a:' +
            (n ? 0.09 + 0.5 * Math.sqrt(pct) : 0) +
            '">' +
            (state.scale === 'pct' ? (100 * pct).toFixed(1) + '%' : n) +
            '<small>' +
            n +
            '/' +
            g.length +
            '</small></button>'
          );
        }),
      ];
    }),
    'heatmap',
  );
}
function sensitivity(offset = 0) {
  const each = scopes.map(([id]) => sample(id));
  return tab(
    ['本批主题', ...scopes.map(([_, t]) => t), '等窗口与全部之差'],
    names.slice(offset, offset + 12).map((t) => {
      const cells = each.map((rs) => ({
        n: rs.filter((r) => r.tags.includes(t)).length,
        total: rs.length,
      }));
      const [a, b] = cells;
      return [
        html(t),
        ...cells.map((x) =>
          x.total
            ? '<b>' + x.n + ' / ' + x.total + '</b>　' + ((100 * x.n) / x.total).toFixed(1) + '%'
            : '—',
        ),
        a.total && b.total ? (100 * (b.n / b.total - a.n / a.total)).toFixed(1) + ' 个百分点' : '—',
      ];
    }),
    'compact',
  );
}
const reviewPages = Array.from({ length: Math.max(1, Math.ceil(names.length / 12)) }, (_, i) => i * 12);
for (const n of reviewPages) {
  const suffix = n ? String(n / 12 + 1) : '',
    count = reviewPages.length > 1 ? ' · ' + (n / 12 + 1) : '';
  const part = names.slice(n, n + 12);
  page(
    4,
    'heat' + suffix,
    '主题热图' + count,
    '哪些评价值得展开？' + count,
    '每条同一主题记一次，可命中多项。合并列按纳入条数加权。空白样本与零提及分开。',
    controls('scope', scopes) +
      controls('scale', [
        ['pct', '提及率'],
        ['count', '条数'],
      ]) +
      '<div class="range"></div><div id="map' +
      suffix +
      '" data-heat="' +
      n +
      '">' +
      heat(n) +
      '</div>' +
      (n === 0 ? '<div class="fullNote">' + band('全批次观察', p.reviewNote) + '</div>' : ''),
    '等窗口取原批次各款最短的前 ' +
      cut +
      ' 条后排除，切换商品时固定窗口。同文检验仅按同款、同规格和规范化后的正文加追评留首条。',
  );
  page(
    4,
    'sensitivity' + suffix,
    '样本敏感性' + count,
    '换一种口径，结论会变吗？' + count,
    '三组独立计算。分母为所选商品在对应口径下的纳入记录数。',
    '<div data-sensitive="' + n + '">' + sensitivity(n) + '</div>',
    '等窗口的有效分母不一定相同。百分点差值从原始比例计算。',
  );
  page(
    4,
    'tags' + suffix,
    '主题定义' + count,
    '如何读懂主题计数？' + count,
    '按归档标签初编，结合原文与追评二次复核。未命中当前主题的记录也保留。',
    tab(
      ['本批主题', '倾向', '原始标签', '纳入依据'],
      part.map((t) => {
        const [sign, src, rule] = p.themes[t];
        return [html(t), html(sign), html(src.join('、') || '逐条复核'), html(rule)];
      }),
      'compact definitions',
    ) +
      (n
        ? ''
        : button('reviews', '全批修订 ' + Object.keys(p.edits).length + ' 条', '', '~edits') +
          button('reviews', '全批排除 ' + (reviews.length - good.length) + ' 条', '', '~out')),
    '只对本批观察负责。没有提及不表示缺少该功能或对它满意。',
  );
}
page(
  4,
  'voices',
  '评价原声',
  '把买家的话放回具体规格',
  '原话均从已纳入的评价正文或追评连续摘取。点击编号可读到完整上下文。',
  '<div class="voices">' +
    p.voices
      .map(([t, id, q]) => {
        let r = good.find((x) => x.key === id);
        return (
          '<div><small>' +
          ref('@' + id) +
          ' ' +
          html(t) +
          '　/　' +
          html(brands[r.k].name) +
          '</small><blockquote>“' +
          html(q) +
          '”</blockquote><small>' +
          html(r.sku || '未记录规格') +
          '</small></div>'
        );
      })
      .join('') +
    '</div>',
  '选取对判断有帮助的原声和反例，不能由个案推断整体发生率。',
);
if (p.pairs.length)
  page(
    4,
    'linkage',
    '规格与评价',
    '比的这两款，买家都说了什么？',
    '仅保留同商品、规格全文完全一致的纳入记录。点击条数阅读原文。',
    tab(
      ['比较项目', '规格一 · 同名评价', '规格二 · 同名评价'],
      p.pairs.map(([t, a, b]) => [
        html(t),
        ...[a, b].map((id) => {
          const s = skus[id],
            n = matching(s).length;
          return (
            priceItem(s) +
            button('reviews', n + ' 条' + (n < 5 ? ' · 稀少' : ''), s.k, '=' + id) +
            '<div class="tiny">' +
            html(s.label) +
            '</div>'
          );
        }),
      ]),
      'compact',
    ),
    '异名、缺规格、改名或组合选项均可能漏配。同一名称可能对应多条价格行，不能累加为成交数。',
  );
if (p.needs.length) page(
  4,
  'needs',
  '需求假设',
  '哪些要做好，哪些值得加钱？',
  '借用 Kano 分类提出待验证假设。未进行正反问题调查，不能据此确定需求类型。',
  textTable('需求假设|使用期望|来自哪里|怎样验证', p.needs),
);
if (p.journey.length) page(
  4,
  'journey',
  '购买旅程',
  '从第一次选择到实际使用',
  '沿着决策顺序找出买家容易犹豫、选错或产生落差的环节。',
  textTable('环节|顾虑|证据|建议动作', p.journey),
);
const mains = keys.map((k) => allPhotos(k, '主图')),
  positions = Array.from(
    { length: Math.max(0, ...mains.flat().map((i) => +i.key.split('M')[1])) },
    (_, n) => n + 1,
  );
function wall(mode) {
  let ns = ['all', 'small'].includes(mode) ? positions : positions.filter((n) => n === +mode);
  return (
    '<div class="scroll"><div class="tiles ' +
    (mode === 'small' ? 'small' : ns.length === 1 ? 'large' : '') +
    '" style="--columns:' +
    Math.max(ns.length, 1) +
    '">' +
    keys
      .map((k) => allPhotos(k, '主图'))
      .map((rs, i) => {
        let k = keys[i];
        return (
          '<a class="name" href="#brand' +
          k +
          '">' +
          k +
          '<br>' +
          html(brands[k].name) +
          '</a>' +
          ns
            .map((n) => {
              const id = rs.find((a) => +a.key.split('M')[1] === n)?.key;
              return id ? photo(id, brands[k].main[id]) : '<div class="blank">第 ' + n + ' 位缺图</div>';
            })
            .join('')
        );
      })
      .join('') +
    '</div></div>'
  );
}
page(
  5,
  'wall',
  '主图矩阵',
  '同一个图位，谁回答了买家的问题？',
  '切到缩略图模拟小图浏览。点击任意图片查看原图，可用方向键前后切换。',
  controls('tile', [
    ['all', '完整矩阵'],
    ['small', '缩略图'],
    ...positions.map((n) => [String(n), '第 ' + n + ' 图']),
  ]) +
    '<div id="tilewall">' +
    wall('all') +
    '</div>' +
    band('图位解读', p.mainNote),
  '按归档主图顺序比较，留白代表未留存。图位分析不推断点击率或转化率。',
);
const phases = ['场景', '体验', '证明', '选购'];
const details = (k) => allPhotos(k, '详情').filter((a) => brands[k].detail[a.key] !== '排除');
const dkeys = keys.filter((k) => details(k).length);
const best = p.pairs.find((x) => x[3] === '同档' && x[1][0] !== x[2][0]);
let selected = [
  ...new Set([...(best ? [best[1][0], best[2][0]] : []), ...dkeys].filter((x) => dkeys.includes(x))),
].slice(0, 2);
const legend = phases.map((t, i) => '<span class="c' + i + '">' + t + '</span>').join('');
function stacks() {
  return keys
    .map((k) => {
      let h = items[k].height;
      return (
        '<div class="stack"><b>' +
        html(label(k)) +
        '</b><div class="stripe">' +
        (Object.keys(h).length
          ? phases
              .map(
                (t, i) =>
                  '<i class="c' +
                  i +
                  '" title="' +
                  t +
                  ' ' +
                  h[t] +
                  '%" style="width:' +
                  h[t] +
                  '%">' +
                  (h[t] >= 7 ? h[t] + '%' : '') +
                  '</i>',
              )
              .join('')
          : '无可用图片') +
        '</div><small>' +
        details(k).length +
        ' / ' +
        allPhotos(k, '详情').length +
        ' 张</small></div>'
      );
    })
    .join('');
}
page(
  6,
  'height',
  '详情结构',
  '详情页把篇幅用在了哪里？',
  '按 AIDA 的四个说服任务近似分段。用场景吸引注意，体验激发兴趣，证明增强信心，选购推动行动。',
  '<div class="legend">' +
    legend +
    '</div>' +
    stacks() +
    tab(
      ['商品', ...phases, '顺序、例外与建议'],
      keys.map((k) => [
        html(brands[k].name),
        ...phases.map((t) => (items[k].height[t] != null ? items[k].height[t] + '%' : '—')),
        ref(brands[k].path),
      ]),
      'heightTable',
    ) +
    band('重排建议', p.detailNote),
  '按图像高 ÷ 宽计算等宽展示长度，剔除指定的广告、规则等后按主任务计一次。每行末尾为纳入张数 / 原始张数。百分比有舍入，不代表浏览时长。',
);
if (dkeys.length)
  page(
    6,
    'detail',
    '长图并排',
    '沿着真实图序，比较说服过程',
    '任选两到三款。同步按各列可滚动长度折算，跳转按钮定位每列首次出现该任务的位置。',
    '<div class="onpaper"><div class="printstrip" style="--n:' +
      keys.length +
      '">' +
      keys
        .map(
          (k) =>
            '<div><h3>' +
            html(label(k)) +
            '</h3>' +
            brands[k].anchors
              .slice(0, 2)
              .map((id) => photo(id, brands[k].detail[id]))
              .join('') +
            '</div>',
        )
        .join('') +
      '</div>' +
      note('打印版选各款前两张关键图。请在离线 HTML 中比较完整序列。') +
      '</div><div id="picks"></div><div class="jump"><label><input id="sync" type="checkbox" checked> 同步滚动</label>' +
      ['起点', ...phases].map((t, i) => '<button data-jump="' + i + '">' + t + '</button>').join('') +
      '<span id="info" role="status"></span></div><div class="scroll"><div id="ribbons"></div></div>' +
      button('image', '查看全部图片，含排除项'),
    '此处只展示纳入分析的详情图。场景等标注为研究者对整张图的主要用途判断。',
  );
function ribbons() {
  if (!dkeys.length) {
    if ($('#ribbons')) {
      $('#picks').innerHTML = '';
      $('#ribbons').innerHTML = note('所选商品暂无有效详情图');
    }
    return;
  }
  $('#picks').innerHTML = dkeys
    .slice(0, 3)
    .map(
      (_, j) =>
        '<select aria-label="第 ' +
        (j + 1) +
        ' 列" data-col="' +
        j +
        '">' +
        opts(
          [...(j === 2 ? [['', '＋ 添加第三款']] : []), ...dkeys.map((k) => [k, label(k)])],
          selected[j] || '',
        ) +
        '</select>',
    )
    .join('');
  $('#ribbons').style.setProperty('--cnt', selected.length);
  $('#ribbons').innerHTML = selected
    .map(
      (k) =>
        '<div><div class="rname">' +
        html(label(k)) +
        '</div><div class="ribbon" tabindex="0" aria-label="' +
        html(label(k)) +
        '详情序列">' +
        details(k)
          .map((i) => {
            const t = brands[k].detail[i.key];
            return (
              '<button class="strip" data-img="' +
              i.key +
              '" data-task="' +
              t +
              '"><span class="c' +
              phases.indexOf(t) +
              '">' +
              i.key +
              '　' +
              t +
              '</span><img alt="' +
              i.key +
              '" data-src="' +
              i.key +
              '" width="' +
              i.w +
              '" height="' +
              i.h +
              '" loading="lazy"></button>'
            );
          })
          .join('') +
        '</div></div>',
    )
    .join('');
  loadPhotos($('#ribbons'));
  $('#info').textContent = '';
  const cols = $$('.ribbon');
  for (const pane of cols)
    pane.onscroll = () => {
      if (pane.dataset.target !== undefined && Math.abs(+pane.dataset.target - pane.scrollTop) < 1)
        return;
      delete pane.dataset.target;
      if (!$('#sync').checked) return;
      const f = pane.scrollTop / Math.max(1, pane.scrollHeight - pane.clientHeight);
      for (const x of cols)
        if (x !== pane) {
          x.scrollTop = f * (x.scrollHeight - x.clientHeight);
          x.dataset.target = x.scrollTop;
        }
    };
}
function jump(i) {
  let absent = [];
  $$('.ribbon').forEach((pane, n) => {
    let x = pane.querySelector(i ? '[data-task="' + phases[i - 1] + '"]' : '.strip');
    if (!x) {
      absent.push(selected[n]);
      return;
    }
    pane.scrollTop = x.offsetTop;
    pane.dataset.target = pane.scrollTop;
  });
  $('#info').textContent = absent.length ? absent.join('、') + ' 无此任务' : '各列已定位';
}

if (p.shoot.length) page(
  7,
  'shoot',
  '五图策划',
  '把研究结论变成一组主图',
  '每个图位只解决一个问题。先确定可拍的实物、动作和对照条件。',
  textTable('图位|画面|信息与拍摄要求', p.shoot),
  '商家归档图片只供内部对照。正式投放应使用自有或已授权素材。',
);
if (p.story.length) page(
  7,
  'story',
  '详情脚本',
  '怎样把兴趣变成有依据的选择？',
  '按浏览顺序安排画面、证据与行动提示。',
  textTable('说服任务|画面内容|验收标准', p.story),
);
if (p.opportunities.length) page(
  8,
  'gaps',
  '差异化矩阵',
  '从需求强度和竞品覆盖确定试验顺序',
  '优先级是本轮资源假设下的判断。成本分级有待供应商报价验证。',
  textTable('顺序|机会|需求证据|竞品覆盖|成本与价值|验证和放弃条件', p.opportunities),
);
if (p.strategies.length) page(
  8,
  'strategy',
  '方案比较',
  '不同资源条件下，分别怎么做？',
  '先核对团队能做什么，再决定主攻的购买场景和停损条件。',
  textTable('方案|适用条件|产品与价格|投入重点|停损条件', p.strategies),
  p.limit,
);
if (p.actions.length) page(
  8,
  'actions',
  '执行清单',
  '第一轮试验如何决定去留？',
  '以下为建议的分工和验证标准，尚未执行。试验前登记预算、样本量、主指标和可接受损失。',
  textTable('负责人 / 顺序|任务|交付物|决策标准', p.actions) + band('本轮范围', p.hypothesis),
  '建议分开验证产品、价格和素材。同一轮只改变一个关键变量，并记录退货、投诉等副作用。',
);
const stops = { 'sample limit': '达到当批采样上限', 'no additional visible rows': '无新增可见评价' };
const cp = data.checkpoint,
  pricesFor = (k) => prices.filter((s) => s.k === k),
  totals = (k, t) => pricesFor(k).filter((s) => s.basis === t).length;
page(
  9,
  'source',
  '来源与限制',
  '这份研究可以支持哪些决定？',
  p.limit,
  tab(
    ['商品 / 编号', '来源与商品时间', '价格行数', '评价 · 纳入 / 原始', '图 · 主 / 详', '评价时间与排序'],
    keys.map((k) => {
      const a = items[k];
      return [
        html(label(k)) + '<div class="tiny">' + html(a.id) + '</div>',
        html(a.source) + (a.grade ? ' · ' + html(a.grade) + ' 级' : '') + '<br>' + html(a.at) +
          (a.assistAt ? '<br>补核 ' + html(a.assistAt) : ''),
        ['选中价', '标价', '排除', '待核']
          .map((t) => (totals(k, t) ? t + ' ' + totals(k, t) : ''))
          .filter(Boolean)
          .join(' / ') || '未取得',
        good.filter((r) => r.k === k).length + ' / ' + a.raw,
        allPhotos(k, '主图').length + ' / ' + allPhotos(k, '详情').length,
        html(a.review_at) +
          '<br>' +
          html(
            String(a.order || '未记载')
              .replace(/^为你展示真实评价\s*默认排序\s*款式筛选$/, '默认排序')
              .replace(/\s+/g, ' · '),
          ) +
          '<br>' +
          html(stops[a.status] || a.status || '停止原因未记录'),
      ];
    }),
    'compact',
  ) +
    (cp.ego
      ? band(
          '原归档进度',
          '报告纳入 ' + keys.length + ' 款，其中有选中价 ' +
            keys.filter((k) => items[k].selected).length + ' 款，未取得图位 ' +
            (cp.missingSlots ?? '未记录') + '。缺图不自动重试。' +
            '原 EGO 独立采集 ' + cp.ego.complete + ' 款。' +
            (cp.protected ? '原采集暂停，离线分析不改写断点。' : ''),
        )
      : '') +
    band(
      '解读边界',
      '本次使用 ' +
        cards.length +
        ' 条搜索记录、' +
        reviews.length +
        ' 条评价，排除 ' +
        (reviews.length - good.length) +
        ' 条，保留 ' +
        good.filter((x) => x.duplicate).length +
        ' 条同文候选。样本由研究者选取，不代表市场全貌。页面选中价、导出标价、搜索展示价分开记录，均非结算承诺。',
    ) +
    band(
      '复核方式',
      '点击图号、评价号、搜索位次或价格号回到原始记录。底表保留分析依据和三组主题计数。所有金额按人民币元展示。',
    ),
  '内部研究用 · ' + p.channel + ' · ' + p.period + ' · 版本 2.0 · 本地离线快照',
);
/*decision*/
if (guide) setupPages();
const chapterNumbers = [...new Set(pages.map(({ g }) => g))];
$('#report').innerHTML = pages
  .map(
    ({ id, g, h, lead, body, foot }, i) =>
      '<section class="sheet" id="' +
      id +
      '"><div class="inside"><div class="folio"><span>' +
      two(chapterNumbers.indexOf(g) + 1) +
      '　' +
      chapters[g] +
      '</span><small>' +
      html(p.category) +
      '　 /　 ' +
      two(i + 1) +
      ' — ' +
      two(pages.length) +
      '</small></div>' +
      (h ? '<h2>' + html(h) + '</h2><p class="lead">' + ref(lead) + '</p>' : '') +
      body +
      (foot ? '<div class="foot">' + ref(foot) + '</div>' : '') +
      '</div></section>',
  )
  .join('');
$('#toc').innerHTML = pages
  .map(
    ({ id, g, nav }, i) =>
      (i && g !== pages[i - 1].g ? '<div>' + two(chapterNumbers.indexOf(g) + 1) + '　' + chapters[g] + '</div>' : '') +
      '<a href="#' +
      id +
      '">' +
      html(nav) +
      '</a>',
  )
  .join('');
$('#meta').textContent = p.channel + '　·　离线版';
loadPhotos($('#report'));
ribbons();
const dataset = { market: cards, sku: prices, reviews, image: images };
const types = { market: '搜索结果', sku: '规格与价格', reviews: '买家评价', image: '图像证据' };
let library = '',
  subset = null,
  caption = '',
  gallery = [],
  currentPic = 0;
function highlighted(s, term = $('#filter').value.trim()) {
  if (!term) return html(s);
  const escaped = term.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  return s
    .split(new RegExp('(' + escaped + ')', 'ig'))
    .map((x, i) => (i % 2 ? '<mark>' + html(x) + '</mark>' : html(x)))
    .join('');
}
function describe(x) {
  if (library === 'image') {
    const b = brands[x.k];
    return photo(x.key, b.main[x.key] || b.detail[x.key]) + '<small>' + x.w + ' × ' + x.h + '</small>';
  }
  if (library === 'reviews') {
    return (
      '<strong>' +
      html(x.key) +
      '　' +
      html(brands[x.k].name) +
      '</strong>　<small>' +
      html(x.date) +
      ' · ' +
      html(x.sku || '规格未知') +
      '</small><p>' +
      highlighted(x.body) +
      '</p>' +
      (x.more ? '<p>追评　' + highlighted(x.more) + '</p>' : '') +
      '<small>' +
      html(x.exclude ? '排除 · ' + x.exclude : '纳入 · ' + (x.tags.join(' / ') || '未编码')) +
      '　原标签　' +
      html(x.rawTags.join(' / ') || '无') +
      '</small>' +
      (x.dismissed?.length ? '<p>词义复核　' + html(x.dismissed.join(' / ')) + '</p>' : '') +
      (x.audit ? '<p>二审　' + html(x.audit) + '</p>' : '') +
      (x.signals?.length ? '<p>线索　' + html(x.signals.join(' / ')) + '</p>' : '') +
      (x.why ? '<p>修订　' + html(x.why) + '</p>' : '') +
      (x.duplicate ? '<p>同文首条　' + ref('@' + x.duplicate) + '</p>' : '')
    );
  }
  if (library === 'market')
    return (
      '<strong>#' +
      html(x.n) +
      '　' +
      fmt(x.price) +
      ' ' +
      html(x.tag) +
      '　' +
      html(x.pay) +
      '</strong><p>' +
      html(x.title) +
      '</p><small>' +
      html(x.shop) +
      ' · ID ' +
      html(x.id) +
      (x.via ? ' · 推广跳转域' : '') +
      '</small>'
    );
  return (
    '<strong>' +
    html(x.key) +
    '　' +
    html(brands[x.k].name) +
    '　' +
    html(x.basis) +
    ' ' +
    fmt(x.amount) +
    '</strong><p>' +
    html(x.label) +
    '</p><small>' +
    html(x.note) +
    '　' +
    html(x.at) +
    '</small>'
  );
}
function filter() {
  const q = $('#filter').value.trim().toLowerCase(),
    k = $('#brand').value,
    c = $('#condition').value;
  let shown = (subset || dataset[library]).filter((r) => {
    if (k && k !== r.k) return false;
    if (
      c &&
      !(library === 'reviews'
        ? c === '纳入'
          ? !r.exclude
          : c === '排除'
            ? !!r.exclude
            : c === '修订'
              ? r.why
              : c === '同文候选'
                ? r.duplicate
                : r.tags.includes(c)
        : library === 'market'
          ? c === '推广跳转域'
            ? r.via
            : !r.via
          : r.kind === c || r.basis === c)
    )
      return false;
    return (
      !q ||
      [
        r.k && brands[r.k].name,
        r.key,
        r.n ? '#' + r.n : '',
        r.id,
        r.sku,
        r.title,
        r.shop,
        r.body,
        r.more,
        r.date,
        r.tags,
        r.rawTags,
        r.why,
        r.label,
        r.note,
        r.basis,
        r.amount,
        r.pay,
        r.tag,
        r.band,
        r.price,
        r.k && brands[r.k].main[r.key],
        r.k && brands[r.k].detail[r.key],
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  });
  $('#amount').textContent =
    (caption ? caption + '　·　' : '') +
    '显示 ' +
    shown.length +
    ' / ' +
    (subset || dataset[library]).length +
    ' 项';
  $('#rows').className = library;
  $('#rows').innerHTML =
    shown.map((x) => '<article>' + describe(x) + '</article>').join('') ||
    '<p>没有匹配记录，可清除条件。</p>';
  $('#rows').scrollTop = 0;
  loadPhotos($('#rows'));
}
function openLib(type, k = '', term = '', cutRows = null, context = '') {
  library = type;
  subset = cutRows;
  caption = context;
  const filters = {
    market: ['推广跳转域', '其余结果'],
    sku: ['选中价', '标价', '排除', '待核'],
    reviews: ['纳入', '排除', '修订', '同文候选', ...names],
    image: ['主图', '详情'],
  };
  if (term.startsWith('=')) {
    const s = skus[term.slice(1)];
    subset = matching(s).filter((r) => sample(state.scope).includes(r));
    caption = s.key + '　' + s.label + ' · 当前筛选';
    term = '';
  }
  $('#lt').textContent = types[type];
  $('#brand').innerHTML = opts([['', '全部商品'], ...allKeys.map((x) => [x, label(x)])], k);
  $('#condition').innerHTML = opts(
    [['', '全部条件'], ...filters[type].map((t) => [t, t])],
    term === '~edits' ? '修订' : term === '~out' ? '排除' : '',
  );
  $('#filter').value = '';
  filter();
  if (!$('#lib').open) $('#lib').showModal();
}
function showImage(id) {
  const a = photos[id],
    b = brands[a.k];
  gallery = allPhotos(a.k, a.kind);
  currentPic = gallery.findIndex((x) => x.key === id);
  $('#photoid').textContent =
    id + ' · ' + b.name + ' · ' + (b.main[id] || b.detail[id]) + '　' + a.w + ' × ' + a.h;
  $('#full').src = a.src;
  $('#full').className = '';
  $('#actual').textContent = '原始尺寸';
  if (!$('#zoom').open) $('#zoom').showModal();
  $('#viewer').scrollTop = $('#viewer').scrollLeft = 0;
  $('#prev').disabled = currentPic === 0;
  $('#next').disabled = currentPic === gallery.length - 1;
}
function locate(id) {
  if (photos[id]) return showImage(id);
  const type = skus[id] ? 'sku' : id.startsWith('#') ? 'market' : 'reviews';
  openLib(
    type,
    '',
    '',
    dataset[type].filter((x) => (type === 'market' ? '#' + x.n === id : x.key === id)),
    '编号 ' + id,
  );
}
function refreshTables() {
  $$('[data-heat]').forEach((n) => (n.innerHTML = heat(+n.dataset.heat)));
  $$('[data-sensitive]').forEach((n) => (n.innerHTML = sensitivity(+n.dataset.sensitive)));
}
function change(group, value) {
  state[group] = value;
  $$('[data-group="' + group + '"]').forEach((x) =>
    x.setAttribute('aria-pressed', x.dataset.val === value),
  );
  if (group === 'tile') {
    $('#tilewall').innerHTML = wall(value);
    loadPhotos($('#tilewall'));
  } else if (group === 'market') $('#marketplot').innerHTML = market(value);
  else if (guide) refreshReviews();
  else refreshTables();
}
document.addEventListener('click', (event) => {
  let a = event.target.closest('a,button');
  if (!a) return;
  let x = a.dataset;
  if (a.closest('#side')) document.body.classList.remove('open');
  if (x.lib) openLib(x.lib, x.brand, x.key);
  else if (x.close) $('#' + x.close).close();
  else if (x.img) showImage(x.img);
  else if (x.ref) locate(x.ref);
  else if (x.group) change(x.group, x.val);
  else if (x.jump) jump(+x.jump);
  else if (x.band)
    openLib(
      'market',
      '',
      '',
      selectedMarket(state.market).filter((r) => (r.band || '未分组') === x.band),
      x.band + ' · ' + modes.find((z) => z[0] === state.market)[1],
    );
  else if (x.hit) {
    const t = names[+x.hit];
    openLib(
      'reviews',
      x.k,
      '',
      sample(state.scope).filter((r) => r.tags.includes(t) && (!x.k || x.k === r.k)),
      t + ' · ' + scopes.find((z) => z[0] === state.scope)[1],
    );
  } else if (a.id === 'reset') openLib(library);
  else if (a.id === 'menu') document.body.classList.toggle('open');
  else if (a.id === 'print') window.print();
  else if (a.id === 'prev' || a.id === 'next')
    showImage(gallery[currentPic + (a.id === 'next' ? 1 : -1)].key);
  else if (a.id === 'actual')
    a.textContent = $('#full').classList.toggle('actual') ? '适合窗口' : '原始尺寸';
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.body.classList.remove('open');
  if ($('#zoom').open) {
    if (e.key === 'ArrowLeft') $('#prev').click();
    if (e.key === 'ArrowRight') $('#next').click();
  }
});
for (let node of $$('#filters select,#filter')) node.addEventListener('input', filter);
document.addEventListener('change', (e) => {
  if (e.target.dataset.col === undefined) return;
  let index = +e.target.dataset.col,
    val = e.target.value,
    other = selected.indexOf(val);
  if (other >= 0 && selected[index] === undefined) {
    ribbons();
    $('#info').textContent = '请选尚未展示的商品';
    return;
  }
  if (other >= 0) selected[other] = selected[index];
  selected[index] = val;
  selected = selected.filter(Boolean);
  if (selected.length < Math.min(2, dkeys.length))
    selected.push(dkeys.find((k) => !selected.includes(k)));
  ribbons();
});
let previous = -1;
function spy() {
  if (document.body.classList.contains('printing')) return;
  let i = 0;
  const sheets = $$('.sheet');
  const links = $$('#toc a');
  sheets.forEach((s, j) => {
    if (!s.hidden && s.getBoundingClientRect().top <= 145) i = j;
  });
  let max = document.documentElement.scrollHeight - innerHeight;
  if (scrollY >= max - 2) i = sheets.findLastIndex((x) => !x.hidden);
  $('#progress').style.width = Math.min(100, (100 * scrollY) / Math.max(1, max)) + '%';
  if (i === previous) return;
  previous = i;
  if (guide) saveLocation(pages[i].id);
  links.forEach((a, j) => a.classList.toggle('active', j === i));
  $('#current').textContent = p.category + '　/　' + pages[i].nav;
  $('#num').textContent = two(i + 1) + ' / ' + pages.length;
  let toc = $('#toc'),
    a = links[i];
  if (a.offsetTop < toc.scrollTop || a.offsetTop + a.offsetHeight > toc.scrollTop + toc.clientHeight)
    toc.scrollTop = Math.max(0, a.offsetTop - 90);
}
if (guide) activate();
window.addEventListener('scroll', spy, { passive: true });
window.addEventListener('resize', spy);
spy();
let saved;
function preprint() {
  if (saved) return;
  saved = { ...state };
  if (guide) preparePaper();
  document.body.classList.add('printing');
  if (cards.length) change('market', 'all');
  change('tile', 'all');
  change('scope', 'all');
  change('scale', 'pct');
  for (let img of $$('#report img')) if (img.getClientRects().length) img.loading = 'eager';
  for (let s of $$('.inside')) {
    s.style.zoom = '1';
    const z = Math.min(1, 1035 / Math.max(s.scrollWidth, 1), 714 / Math.max(s.scrollHeight, 1));
    s.style.zoom = String(z);
  }
}
window.addEventListener('beforeprint', preprint);
window.addEventListener('afterprint', () => {
  document.body.classList.remove('printing');
  $$('.inside').forEach((s) => (s.style.zoom = ''));
  if (saved) {
    for (const [g, v] of Object.entries(saved)) if (g !== 'market' || cards.length) change(g, v);
    if (guide) restorePaper();
    saved = null;
  }
  spy();
});
