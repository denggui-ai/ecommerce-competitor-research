// Each comparison column owns one price identity. Never inherit sibling claims.
const op20 = p.operations,
  audit20 = data.operations,
  mobile20 = matchMedia('(max-width:720px)');
const project20 = 'P-' + data.snapshot.slice(0, 10);
function kpis20() {
  const [n, b, c] = audit20.coverage;
  return (
    '<div class="stats20">' +
    [
      [b + ' / ' + c, '有选中价的商品'],
      [n + ' 行', '已核选项'],
      [good.length + ' 条', '评价纳入'],
      [good.filter((x) => x.audit).length + ' 条', '复核后未归类'],
    ]
      .map(([v, title]) => '<div><b>' + html(v) + '</b> ' + html(title) + '</div>')
      .join('') +
    '</div>'
  );
}
const selected20 = {};
let peer20 = '';
function tab20(head, rows, cl = '') {
  const t = document.createElement('template');
  t.innerHTML = tab(head, rows, 'm20 matrix ' + cl);
  for (const tr of t.content.querySelectorAll('tbody tr')) {
    const vals = new Set();
    for (const [i, td] of [...tr.cells].entries()) {
      td.dataset.label = head[i];
      if (i >= 2) {
        const tx = td.textContent.trim();
        if (/^(待核|未见|暂无|无法)/.test(tx)) td.classList.add('unknown20');
        else vals.add(tx.replace(/\s*[A-Z](?:-[MD])?\d+$/, ''));
      }
    }
    if (vals.size > 1) tr.classList.add('diff20');
  }
  return t.innerHTML;
}
function pin19(reset = false) {
  const mobile = !paperState && mobile20.matches,
    max = mobile ? 2 : 3,
    rs = sample(state.scope),
    old = $$('#pinBar input:checked')
      .map((x) => x.value)
      .filter((k) => keys.includes(k));
  const columns = keys
    .map((k) => {
      const poss = prices.filter(
        (x) =>
          x.k === k &&
          activeSku(x.key) &&
          ['选中价', '标价'].includes(x.basis) &&
          Number.isFinite(x.amount),
      );
      const exact = $('#aSpec').value,
        part = $('#aContains').value.trim().toLowerCase();
      const restricted = !!exact || !!part || selected19 >= 0;
      const named = [...new Set(rs.filter((r) => r.k === k && r.sku).map((r) => r.sku))];
      if (restricted && !poss.length && !named.length) return null;
      const x =
        (!paperState && poss.find((y) => y.key === selected20[k])) ||
        poss.find((y) => y.key === brands[k].primary) ||
        poss[0];
      const opt =
        x?.label || (exact && named.includes(exact) ? exact : named.length === 1 ? named[0] : '');
      const bag = opt ? rs.filter((r) => r.k === k && r.sku === opt) : [];
      return { k, x, opt, bag, poss };
    })
    .filter(Boolean);
  let shown = columns.filter((c) => !reset && !paperState && old.includes(c.k)).slice(0, max);
  if (!shown.length) shown = columns.slice(0, max);
  const alone = shown.length === 1 ? shown[0] : null;
  if (reset && !paperState) peer20 = '';
  const peers = alone ? alone.poss.filter((x) => x.key !== alone.x?.key) : [];
  const other = !paperState && peers.find((x) => x.key === peer20);
  if (!paperState)
    $('#pinBar').innerHTML =
      columns
        .map(
          (c) =>
            '<label><input type="checkbox" value="' +
            c.k +
            '" ' +
            (shown.includes(c) ? 'checked' : shown.length >= max ? 'disabled' : '') +
            '> ' +
            html(label(c.k)) +
            '</label>',
        )
        .join('') +
      '<div class="picker20">' +
      columns
        .filter((v) => v.poss.length > 1)
        .map(
          ({ k, x, poss }) =>
            '<label>' +
            html(k) +
            ' <select aria-label="' +
            html(label(k) + '选项') +
            '" data-variant="' +
            k +
            '">' +
            opts(
              poss.map((i) => [i.key, i.key + ' ' + i.label]),
              x.key,
            ) +
            '</select></label>',
        )
        .join('') +
      (peers.length
        ? '<label>同款并排 <select id="peer20" aria-label="同一商品的第二个选项">' +
          opts(
            [['', '仅看已选项'], ...peers.map((x) => [x.key, x.key + ' ' + x.label])],
            other?.key || '',
          ) +
          '</select></label>'
        : '') +
      '</div>';
  if (other) {
    const second = {
      ...alone,
      x: other,
      opt: other.label,
      bag: rs.filter((r) => r.k === alone.k && r.sku === other.label),
    };
    shown.push(second);
    columns.splice(columns.indexOf(alone) + 1, 0, second);
  }
  if (!columns.length) {
    $('#pinGrid').innerHTML = $('#metrics19').innerHTML =
      tip('筛选条件下无可比规格。请清除规格或更换组合。');
    return;
  }
  const tone = ({ bag }, side) => {
    const t = names
      .filter((n) => p.themes[n][0] === side)
      .map((t) => [t, tagged(bag, t)])
      .filter((x) => x[1].length)
      .sort((a, b) => b[1].length - a[1].length)[0];
    return t ? html(t[0]) + ' ' + chooseRows(t[1], t[1].length + ' / ' + bag.length) : '未见证据';
  };
  const item = ({ x, opt }) =>
    x ? priceItem(x) + '<br>' + fine(opt) : '待核 ' + fine(opt || '无精确匹配');
  const param = (a, v) => ref(op20.spec[v.x?.key]?.[a] || '待核');
  const cell = (a, v, f) => [html(a), '<strong>' + html(v) + '</strong>', ...shown.map(f)];
  const who = ({ k, x }) => label(k) + ' · ' + (x?.key || '价格待核');
  const h = ['项目', text19('myName') === '待填' ? '我方候选' : text19('myName'), ...shown.map(who)];
  const rows = [
    cell('选项', text19('myPrice'), item),
    cell('整款主图', text19('myScene'), ({ k }) => (firstMain(k) ? photo(firstMain(k)) : '待核')),
    cell('整款定位', text19('myValue'), ({ k }) => ref(brands[k].segment)),
    cell('匹配评价', '按规格全文', ({ bag }) => chooseRows(bag, bag.length + ' 条') || '—'),
    cell('认可线索', text19('myPlus'), (c) => tone(c, '认可')),
    cell('困扰线索', text19('myRisk'), (c) => tone(c, '困扰')),
    ...q19.bench.map(([a, u], i) => cell(a + ' · ' + u, text19('measure' + i), (v) => param(a, v))),
  ];
  $('#pinGrid').innerHTML =
    tab20(h, rows, 'pin19') +
    fine(
      '金色边线标出已知值不同的行。待核不参与比较。选项切换同步工程对标，只勾一款可并排第二个选项。团队试算独立保存。',
    );
  $('#metrics19').innerHTML =
    tab20(
      ['测项', '我方目标与量法', ...columns.map(who)],
      q19.bench.map(([a, u, c, m]) => [
        html(a + ' · ' + u),
        ref(c) + '<br>' + html(m),
        ...columns.map((v) => param(a, v)),
      ]),
    ) + quick('切换对标选项', 'beside');
  loadPhotos($('#pinGrid'));
}
function feedback20(rs) {
  const neg = names
    .filter((t) => p.themes[t][0] === '困扰')
    .map((t) => [t, tagged(rs, t)])
    .filter((a) => a[1].length)
    .sort((a, b) => b[1].length - a[1].length);
  const total = neg.reduce((v, x) => v + x[1].length, 0),
    top = neg[0]?.[1].length;
  let sum = 0;
  $('#bars20').innerHTML =
    (total
      ? neg
          .slice(0, 10)
          .map(([t, set]) => {
            sum += set.length;
            return (
              '<div class="bar20"><span>' +
              html(t) +
              '</span><i><b style="width:' +
              (100 * set.length) / top +
              '%"></b></i>' +
              chooseRows(set, set.length + ' 条') +
              '<em>' +
              per(sum, total) +
              '</em></div>'
            );
          })
          .join('') +
        note(
          '右侧为累计占比。分母是当前 ' +
            rs.length +
            ' 条评价中的 ' +
            total +
            ' 次困扰主题命中，一条可多选。显示前十项。点击数量回查原文。',
        )
      : tip('当前样本未编码到困扰。不能据此推断无风险。')) + quick('查看同条共现', 'couple');
  $('#failure20').innerHTML =
    tab20(
      ['部件与失效', '严重度 / 发现难度', '当前反馈', '检验方法', '停止条件'],
      op20.risk.map(([part, mode, t, s, d, m, stop]) => {
        const set = tagged(rs, t);
        return [
          ref(part) + '<br>' + ref(mode),
          '<b class="' + (s === '高' ? 'high20' : '') + '">' + html(s + ' / ' + d) + '</b>',
          html(t) +
            '<br>' +
            (t === '待核' || !rs.length
              ? '待核'
              : set.length
                ? chooseRows(set, set.length + ' / ' + rs.length)
                : '0 / ' + rs.length),
          ref(m),
          ref(stop),
        ];
      }),
    ) +
    note(
      '主题命中仅用于复核排序，可能同时包含认可与困扰，不能代替失效率。严重度与发现难度为开发预判。风险描述中的编号引用全批次。',
    );
}
function finance20() {
  const blocks = [];
  for (const [c, title] of scenario.entries()) {
    const v = costs.map((_, i) => $('#m' + c + '-' + i).valueAsNumber),
      e = econ(v);
    if (!e) continue;
    const [net, fixed, cap, gain] = e,
      base = [0, net, net - fixed, cap, gain, 0];
    const min = Math.min(...base),
      den = Math.max(...base) - min || 1;
    let plot = ['确认收入', '非采购成本', '留存货值', '推广费', '单笔贡献']
      .map((n, i) => {
        const a = base[i],
          b = base[i + 1];
        return (
          '<div class="bar20 cash20"><span>' +
          n +
          '</span><i><b style="background:' +
          (i === 0 || (i === 4 && gain >= 0) ? '#16735f' : '#bb6638') +
          ';margin-left:' +
          (100 * (Math.min(a, b) - min)) / den +
          '%;width:' +
          (100 * Math.abs(b - a)) / den +
          '%"></b></i><strong>' +
          fmt(i === 4 ? gain : b - a) +
          '</strong></div>'
        );
      })
      .join('');
    const stress = [0, 2, 5].map((rr) => [
      '+' + rr + ' 点',
      ...[1, 1.1, 1.2].map((k) => {
        const x = v.slice();
        x[6] *= k;
        x[11] += rr;
        const y = econ(x)?.[3];
        return (
          '<b class="zone20 ' +
          (y == null ? '' : y >= v[12] ? 'win20' : 'miss20') +
          '">' +
          fmt(y) +
          '</b>'
        );
      }),
    ]);
    blocks.push(
      navTitle(title + ' · 每单贡献') +
        '<div class="pair20"><div>' +
        plot +
        '</div>' +
        tab(['退率 / 获客', '当前', '+10%', '+20%'], stress, 'money20') +
        '</div>',
    );
  }
  $('#econ20').innerHTML = blocks.length
    ? blocks.join('') +
      note('行表示退款率增加的百分点，列表示获客费增幅。绿色达标，橙色低于目标，金额按元。')
    : tip('填完任一情景后查看贡献瀑布图和退款、获客敏感性。');
}

function scatter20() {
  const pts = op20.routes
    .map(([k, t, y]) => ({ k, y: +y, v: skus[brands[k].primary] }))
    .filter((o) => Number.isFinite(o.v?.amount));
  const max = Math.max(1, ...pts.map((o) => o.v.amount));
  // Separate lanes for coincident samples at the same ordinal level.
  return (
    '<div class="plane20">' +
    [3, 2, 1]
      .map((y) => {
        const used = [];
        const points = pts
          .filter((o) => o.y === y)
          .sort((a, b) => a.v.amount - b.v.amount)
          .map(({ k, v }) => {
            const x = (v.amount / max) * 85 + 3;
            let row = used.findIndex((u) => x - u > 17);
            if (row < 0) row = used.length;
            used[row] = x;
            return (
              '<button data-ref="' +
              v.key +
              '" style="left:' +
              x +
              '%;top:' +
              (row * 32 + 5) +
              'px">' +
              html(v.key) +
              ' ' +
              fmt(v.amount) +
              '</button>'
            );
          });
        return (
          '<div><span>' +
          ['', '其他任务', '部分重合', '直接争取'][y] +
          '</span><div style="height:' +
          (10 + Math.max(1, used.length) * 32) +
          'px">' +
          points.join('') +
          '</div></div>'
        );
      })
      .join('') +
    '<p>代表选项价格　¥0 → ' +
    fmt(max) +
    '　·　纵轴为任务相似度，分层内错开重叠点</p></div>'
  );
}
function setup20(add) {
  const o = op20;
  add(
    0,
    'center20',
    '经营总控',
    '下一笔投入，先核哪一项？',
    project20 + '　/　' + o.code + '　/　' + o.revision,
    band('本轮计划', q19.spend) +
      band('暂停条件', o.block) +
      '<div class="live"><div id="status20"></div><div class="actions"><label class="import20">导入统一经营总控台 <input type="file" id="xlsx20" accept=".xlsx"></label><button id="forget20">清除结果</button></div><div id="out20" role="status"></div>' +
      note(
        '只读本次选取的同项目总控工作簿。先在 Excel 完整重算并保存。此处仅显示保存时的摘要缓存，无法判断是否过期。数据不上传，刷新即清除。',
      ) +
      '</div>' +
      textTable('复核环节|在总控台填写|放行依据', [
        ['询价与库存', '同一规格三份报价，填试销期与预算', '单笔贡献和减半销量下的损失同时合格'],
        ['打样与返样', '原始量、版本、责任人和复核照片', '关键项先通过，人工项须签认'],
        ['投放与复测', '同价素材及千次曝光净贡献', '加购、支付、获客与贡献方向一致再复测'],
        ['上市与补货', '第 7、14、30 天累计值，登记退款原因', '核定现金、库存和回测结果后提交评审'],
      ]) +
      '<div class="actions live">' +
      quick('更新网页任务', 'calendar') +
      quick('试算贡献', 'finance') +
      quick('看回测规则', 'learn20') +
      '</div>' +
      note(
        '下单和补货均须人工审批。总控台内 15 张业务表联动。独立分岗工具不自动同步，按编号复核后只转录输入区。',
      ),
  );
  add(
    1,
    'market20',
    '机会评分',
    '七项判断，各自还缺什么证据？',
    '先定权重，再补证。每项在总控台按有利程度评 0 至 5 分，越高越有利。',
    textTable('维度|权重 %|现有证据|还要补充|影响', o.market) +
      band('当前可信范围', p.limit) +
      note(
        '待补证　·　七项均有评分与证据单号后才显示百分制总分。0 为不具备条件，3 为初步支持，5 为自有验证。分数不抵消关键风险。',
      ),
  );
  add(
    1,
    'route20',
    '任务定位',
    '同一个使用任务，买家还会选谁？',
    '主参照与替代方案按任务相似度分组。价格取各款代表选项。选中价、标价分别识别，不能据散点推断成交或销量。',
    scatter20() +
      tab(
        ['竞品', '参照角色', '价格依据', '选择理由', '应对'],
        o.routes.map(([k, t, y, a, b]) => [
          html(label(k)),
          html(t),
          html(skus[brands[k].primary]?.basis || '待核'),
          ref(a),
          ref(b),
        ]),
      ),
  );
  add(
    2,
    'motives20',
    '五层购买路径',
    '买前想得到什么，用后为什么会有落差？',
    '每行对应一个待验证判断。不要用买后评价估算未购买者的放弃原因。',
    textTable('阶段|线索|支持的判断|不能推出|如何验证', o.voice) +
      navTitle('按评价规格全文分组 · 同条交集') +
      (o.contrast.length
        ? tab(
            ['对照', '样本', ...o.topics, '同时提及', '限制'],
            audit20.scope.map(([n, num, a, b, both, ids], i) => [
              html(n),
              '<button data-origin20="' + i + '">' + num + ' 条</button>',
              a,
              b,
              both,
              ref(o.contrast[i][3]),
            ]),
          )
        : note(!data.reviews.some(r => !r.exclude) ? '无可用评价，不计算主题交集。' : '原始规格或主题不足以对照。')) +
      note('仅有对应选项时才可引用价格。提及有重叠，不能直接相加。对照表固定使用本批原始分组。'),
  );
  add(
    6,
    'pareto20',
    '困扰排序',
    '先翻哪几条反馈？',
    '按当前样本的困扰提及数排序。数量少但后果严重的缺陷仍须单独验证。',
    live19('bars20'),
    true,
  );
  add(
    4,
    'risk20',
    '失效与检验',
    '哪种失效应立刻停止试用？',
    '先看后果与发现难度，再回看所选样本中的相关提及。关键缺陷先于综合分数处理。',
    live19('failure20') + band('阻断条件', o.block),
    true,
  );
  add(
    4,
    'bom20',
    '物料清单',
    '报价差异可能来自哪里？',
    '物料和工艺要求均为我方建议。需取得分件报价与实物，才能验证成本。',
    textTable('部件|材料与工艺|成本驱动|验收方法|不接受', o.bom) +
      band(
        '采购复核',
        '物料核价表按净用量、损耗与加工费用拆算。复核包装、开模和税运口径。整件报价和物料估价不能重复扣减。',
      ) +
      quick('查看贡献试算', 'finance'),
  );
  add(
    10,
    'trade20',
    '差异化取舍',
    '哪项差异值得多花钱？',
    '优先保留体验可验证、画面可证明、成本可接受的改动。',
    textTable('方案|用户价值|竞品线索|代价|如何拍清|取舍', o.trade) +
      band('取舍条件', o.block) +
      quick('查看主样定义', 'prd20'),
  );
  add(
    11,
    'prd20',
    '新品定义',
    '第一版样品做到什么程度？',
    o.code + '　/　' + o.revision + '　·　下列标准用于出样确认，未经实测不得当作宣传承诺。',
    textTable('定义项|产品要求|验收与例外', o.prd) +
      band('全程计时', o.process.join(' → ')) +
      band('关键复核', o.critical.join('、') + '。' + o.block),
  );
  add(
    12,
    'learn20',
    '回测与补货',
    '什么结果会改变最初的决定？',
    '在同一口径下比较第 7、14、30 天累计表现，三个窗口不相加。每次记录证据、责任人及决定。',
    textTable('原假设|试验|主指标|保护指标|继续条件|退出动作', o.learn) +
      band(
        '投放漏斗',
        '曝光 → 点击 → 加购 → 支付 → 确认。千次曝光贡献按净回款扣除推广及其他成本，再除以曝光量乘千。与退款、获客费和支付效率同时复核。',
      ) +
      band(
        '补货前',
        '按销量减半重算库存与现金。任何关键缺陷、预算超限或退款超限均先暂停。观察期不足继续收集。',
      ),
  );
}
function task20() {
  const done = q19.calendar.map((a, i) => [a[0], $('#taskCheck' + i).textContent]);
  const outstanding = done.filter((a) => a[1] !== '完成');
  $('#status20').innerHTML =
    '<strong>网页任务　' +
    (done.length - outstanding.length) +
    ' / ' +
    done.length +
    '</strong>　' +
    (outstanding.map((a) => html(a.join(' · '))).join('　') || '记录齐全');
}
function bind20() {
  $('#read20').onclick = () => {
    displayRoles(5);
    reveal('center20');
  };
  $('#all20').onclick = () => {
    displayRoles(0);
    reveal('start');
  };
  $('#pinBar').addEventListener(
    'change',
    (e) => {
      const t = e.target;
      if (t.id === 'peer20') {
        peer20 = t.value;
        pin19();
        return;
      }
      if (t.type === 'checkbox' || t.dataset.variant) peer20 = '';
      if (t.dataset.variant) {
        selected20[t.dataset.variant] = t.value;
        pin19();
      }
    },
    true,
  );
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-origin20]');
    if (!t) return;
    const [group, , , , , ids] = audit20.scope[+t.dataset.origin20];
    openLib(
      'reviews',
      '',
      '',
      good.filter((r) => ids.includes(r.key)),
      group,
    );
  });
  mobile20.addEventListener('change', () => {
    if (!paperState) pin19();
  });
  task20();
  exchange20();
}
