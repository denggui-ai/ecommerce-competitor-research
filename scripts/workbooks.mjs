// Run with the local Codex Node runtime. Only project records from stdin are used.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Workbook, SpreadsheetFile, FileBlob } from '@oai/artifact-tool';
process.stdin.setEncoding('utf8');
let payload = '';
for await (const chunk of process.stdin) payload += chunk;
const p = JSON.parse(payload),
  dir = process.argv[2],
  preview = process.argv[3];
const col = (i) => String.fromCharCode(65 + i),
  money = '"¥"#,##0.00;("¥"#,##0.00);"-"',
  count = '#,##0',
  pct = '0.0%',
  num = '#,##0.00',
  datefmt = 'yyyy-mm-dd';
const font = { name: 'Helvetica Neue', size: 10, color: '#153735' };
const fg = '#10463f',
  band = '#d9eee6',
  shade = '#fff2ca',
  blue = '#1751AD';
const clean = (x) => (typeof x === 'string' && /^[=+\-@]/.test(x) ? "'" + x : x);
const cell = (s, a, v) => (s.getRange(a).values = [[clean(v)]]);
const row = (s, r, arr, start = 1) =>
  (s.getRangeByIndexes(r - 1, start, 1, arr.length).values = [arr.map(clean)]);
const calc = (s, addr, f, fmt) => {
  const g = s.getRange(addr);
  g.formulas = [['=' + f]];
  g.format.font.color = '#000000';
  if (fmt) {
    g.setNumberFormat(fmt);
    g.format.horizontalAlignment = 'right';
  } else g.format.horizontalAlignment = 'center';
};
const tint = (s, a, fill) => (s.getRange(a).format.fill = fill);
const bold = (s, a) => (s.getRange(a).format.font.bold = true);
const ht = (s, r, h) => (s.getRange('B' + r).format.rowHeight = h);
const entry = (s, a, fmt, choices) => {
  const g = s.getRange(a);
  g.format.fill = shade;
  g.format.font.color = blue;
  if (fmt) {
    g.setNumberFormat(fmt);
    g.format.horizontalAlignment = 'right';
  }
  if (choices)
    g.dataValidation = { rule: Array.isArray(choices) ? { type: 'list', values: choices } : choices };
};
// Pasting may bypass spreadsheet validation. Empty input is pending, invalid input stops.
const outside = (addr, min = 0, max = 99999999, whole = false) =>
  'IF(ISNUMBER(' + addr + '),OR(' + addr + '<' + min + ',' + addr + '>' + max +
  (whole ? ',' + addr + '<>INT(' + addr + ')' : '') + '),' + addr + '<>"")';
const lim = (high = 99999999, min = 0, whole = false) => ({
  type: whole ? 'whole' : 'decimal',
  operator: 'between',
  formula1: min,
  formula2: high,
});
const flag = (s, a, cond, color = '#FFDFDB', ink = '#8B231B') =>
  s
    .getRange(a)
    .conditionalFormats.addCustom('=' + cond, { fill: color, font: { color: ink, bold: true } });
function sheet(w, name, title, widths, last) {
  const s = w.worksheets.add(name),
    e = col(widths.length);
  s.showGridLines = false;
  const g = s.getRange('A1:' + e + last);
  g.format.font = font;
  g.format.verticalAlignment = 'center';
  g.format.rowHeight = 24;
  g.format.wrapText = true;
  s.getRange('A1').format.columnWidth = 2;
  widths.forEach((v, i) => (s.getRange(col(i + 1) + '1').format.columnWidth = v));
  cell(s, 'B2', p.category + ' ' + title);
  cell(s, 'B3', name);
  s.getRange('B2').format.font = { ...font, size: 14, bold: true, color: fg };
  s.getRange('B2:' + e + '2').format.borders = { bottom: { style: 'thin', color: '#99c7b2' } };
  ht(s, 1, 7);
  ht(s, 2, 34);
  ht(s, 3, 17);
  ht(s, 4, 8);
  return s;
}
function section(s, r, name, last) {
  cell(s, 'B' + r, name);
  const a = 'B' + r + ':' + last + r;
  tint(s, a, band);
  bold(s, a);
  ht(s, r, 24);
  s.getRange(a).format.borders = { preset: 'outside', style: 'thin', color: '#bbd7ce' };
}
function header(s, r, arr) {
  const a = 'B' + r + ':' + col(arr.length) + r;
  row(s, r, arr);
  tint(s, a, '#eef2f0');
  bold(s, a);
  s.getRange(a).format.horizontalAlignment = 'center';
  ht(s, r, 32);
}
function records(s, a, n) {
  const table = s.tables.add(a, true, n);
  table.showFilterButton = true;
  table.style = 'TableStyleLight1';
}
function remark(s, r, t) {
  cell(s, 'B' + r, t);
  s.getRange('B' + r).format.font.italic = true;
  ht(s, r, 38);
}
const source = '归档 ' + p.period;
const brief = (x) => x.replace(/@/g, '').replaceAll(' · ', ' ');
const op = p.ops,
  project = 'P-' + p.snapshot.slice(0, 10);
const copyShared = (s, r, c, fmt) => calc(s, c + r, 'IF(COUNT($C' + r + ')=1,$C' + r + ',"")', fmt);
function quote(w) {
  const ids = Object.keys(p.refs);
  const s = sheet(w, '供应商报价', '询价核算', [31, 21, 21, 21, 47], 40 + ids.length);
  remark(s, 5, '同款比价 · 甲列共用经营假设');
  cell(s, 'C5', '金额用人民币元');
  cell(s, 'F5', '仅黄底可填，费用没有填 0，比例填 5%。切换方案请到下一页。');
  header(s, 6, ['比较口径', '供应商甲', '供应商乙', '供应商丙', '经营口径']);
  const labels = [
    ['供应商名称', '填写可见的供方名称或报价编号'],
    ['参考 SKU', '可选用下方核价表中的编号，售价可手填覆盖'],
    ['参考选中价', '按编号查找，未核标价不自动带入'],
    ['计划售价覆盖值', '留空沿用参考选中价'],
    ['实际试算售价', '请核实促销口径，避免重复扣减优惠'],
    ['商家承担优惠', '每张支付单的额外优惠'],
    ['出厂报价', '单件含税，未含包装和运费'],
    ['包装与出库运费', '每张发货单均计入'],
    ['平台费率', '按扣除退款后的确认收入计费'],
    ['全额退款率', '假设退款商品可以回收，货损另计'],
    ['每笔退款追加损失', '退运、残损和未回收货值，不重复计入正向运费'],
    ['获客支出', '每张支付单平均推广支出'],
    ['开模总额', '整批金额，现有模具无新增费用填零'],
    ['分摊支付单量', '仅用于开模分摊，不等于起订量'],
    ['其他每单费用', '税差及其他未计入的单笔成本'],
    ['目标每单贡献', '满足目标时才考虑补货'],
    ['起订量', '以件为单位，询价后填写'],
    ['首批采购件数', '不能低于起订量'],
  ];
  labels.forEach(([a, b], i) => {
    cell(s, 'B' + (7 + i), a);
    cell(s, 'F' + (7 + i), b);
    ht(s, 7 + i, 30);
  });
  section(s, 26, '每单贡献与现金占用', 'F');
  const outs = [
    ['核对报价', '先检查缺失项，再看是否达到目标'],
    ['预期确认收入', '扣优惠和全额退款'],
    ['开模分摊', '按支付单量分摊'],
    ['非采购成本', '含正向履约、平台费、退损和开模分摊，不含获客'],
    ['保本获客费', '负数表示无推广支出也会亏损'],
    ['实际每单贡献', '未扣企业固定费用'],
    ['目标采购上限', '按每件未退款货品反推，负值表示方案不可行'],
    ['保本投产比', '确认收入除以保本获客费，分母非正显示 n.a.'],
    ['首批备货货值', '实际出厂价乘以件数，未含模具及履约'],
    ['首付预算参照', '假定全额备货货值和开模费均一次支付'],
    ['决策', '仅核算报价及经营条件，样品需另行验收'],
  ];
  outs.forEach(([a, b], i) => {
    cell(s, 'B' + (i + 27), a);
    cell(s, 'F' + (i + 27), b);
    ht(s, i + 27, 28);
  });
  section(s, 39, '核价来源 ' + source, 'F');
  header(s, 40, ['编号', '商品', '口径', '元', '原始规格']);
  ids.forEach((id, i) => {
    let [name, sku, basis, amt] = p.refs[id];
    row(s, 41 + i, [id, name, basis, amt, sku]);
    ht(s, 41 + i, 52);
  });
  if (ids.length) s.getRange('E41:E' + (40 + ids.length)).setNumberFormat(money);
  for (const [index, c] of [...'CDE'].entries()) {
    const x = (r, f, fmt = money) => calc(s, c + r, f.replaceAll('~', c), fmt);
    entry(s, c + 7);
    if (c === 'C') {
      entry(
        s,
        'C8',
        null,
        ids.length ? { type: 'list', formula1: '$B$41:$B$' + (40 + ids.length) } : null,
      );
      if (op.reference) cell(s, 'C8', op.reference);
    } else x(8, 'IF($C8="","",$C8)', null);
    if (ids.length)
      x(
        9,
        'IF(COUNTIF($B$41:$B$' +
          (40 + ids.length) +
          ',~8)=1,VLOOKUP(~8,$B$41:$E$' +
          (40 + ids.length) +
          ',4,FALSE),"")',
      );
    if (c === 'C') entry(s, 'C10', money, lim());
    else copyShared(s, 10, c, money);
    x(11, 'IF(~10="",IF(COUNT(~9)=1,~9,""),~10)');
    for (let r = 12; r <= 24; r++) {
      const rate = r === 15 || r === 16,
        whole = [20, 23, 24].includes(r);
      if (c !== 'C' && [12, 15, 16, 17, 18, 20, 21, 22, 24].includes(r)) {
        copyShared(s, r, c, rate ? pct : whole ? count : money);
        continue;
      }
      entry(
        s,
        c + r,
        rate ? pct : whole ? count : money,
        rate ? lim(1) : whole ? lim(99999999, 1, true) : lim(),
      );
    }
    x(
      27,
      'IF(OR(' + missing('~7') + ',COUNT(~11:~24)<14),"待补资料",IF(OR(~8<>$C8,~11<>$C11,~12<>$C12,~15<>$C15,~16<>$C16,~17<>$C17,~18<>$C18,~20<>$C20,~21<>$C21,~22<>$C22,~24<>$C24),"口径冲突",IF(OR(MIN(~11:~24)<0,~15>1,~16>=1,~11<=~12,~20<1,~23<1,~24<~23,INT(~24)<>~24,INT(~23)<>~23,INT(~20)<>~20),"核对输入","可计算")))',
      null,
    );
    const f = (r, formula, fmt) => x(r, 'IF(~27="可计算",' + formula + ',"")', fmt);
    f(28, '(~11-~12)*(1-~16)');
    f(29, '~19/~20');
    f(30, '~14+~15*~28+~16*~17+~29+~21');
    f(31, '~28-~30-~13*(1-~16)');
    f(32, '~31-~18');
    f(33, '(~28-~30-~18-~22)/(1-~16)');
    f(34, 'IF(~31>0,~28/~31,"n.a.")', '0.00"x"');
    f(35, '~13*~24');
    f(36, '~35+~19');
    x(37, 'IF(~27<>"可计算",~27,IF(~32>=~22,"贡献达标","暂缓下单"))', null);
  }
  flag(s, 'C37:E37', 'OR(C37="暂缓下单",C37="核对输入")');
  flag(s, 'C27:E27', 'C27="核对输入"');
  flag(s, 'C31:E33', 'AND(C31<>"",C31<0)');
  for (let r of [32, 33, 37]) {
    tint(s, 'B' + r + ':E' + r, '#eaf4ee');
    bold(s, 'B' + r + ':E' + r);
  }
  s.getRange('C37:E37').format.horizontalAlignment = 'center';
  s.freezePanes.freezeRows(6);
  costing20(w);
}
function sample(w) {
  const tests = p.bench,
    end = 7 + tests.length * 3;
  const s = sheet(
    w,
    '样品实测',
    '打样记录',
    [28, 21, 22, 14, 13, 15, 13, 13, 13, 14, 18, 33, 24, 20, 21],
    end,
  );
  remark(s, 5, '填样品号与责任人，读数来自测量明细');
  cell(s, 'D5', source);
  s.getRange('H5:L5').merge();
  cell(
    s,
    'H5',
    '试样对照 ' + (op.trial.join(' / ') || '待核') + '。更换样品或参照请另复制空白表，避免复用旧读数。',
  );
  ht(s, 5, 56);
  cell(s, 'F5', '百分数填 80 表示 80%');
  cell(s, 'M5', '每轮均过线才达标。定性项人工复核。');
  const hdr = [
    '参数',
    '样品号',
    '参照编号',
    '单位',
    '规则',
    '目标值',
    '第 1 轮',
    '第 2 轮',
    '第 3 轮',
    '均值',
    '判定',
    '实测记录或返样原因',
    '测试人',
    '人工决定',
    '样品版本',
  ];
  header(s, 7, hdr);
  const defaults = op.trial,
    codes = [...new Set([...defaults, ...Object.keys(p.refs)])];
  for (let j = 0; j < tests.length; j++) {
    let [item, unit, target, how, rule] = tests[j];
    for (let i = 0; i < 3; i++) {
      const r = 8 + j * 3 + i;
      row(s, r, [item, null, i === 0 ? '自有样' : defaults[i - 1] || '其他', unit, rule]);
      ht(s, r, 40);
      const x = (c, f, fmt) => calc(s, c + r, f.replaceAll('~', String(r)), fmt);
      const mass = op.measure[j][3] === '百分比';
      const percent = mass || unit.normalize('NFKC').trim() === '%';
      for (let round = 0; round < 3; round++) {
        const rr = (r - 8) * 3 + 8 + round;
        const ready = mass ? '测量明细!M' + rr + '="已核平"' : 'COUNT(测量明细!J' + rr + ')=1';
        x('HIJ'[round], 'IF(' + ready + ',测量明细!J' + rr + ',"")', num);
      }
      cell(s, 'P' + r, op.revision);
      x('K', 'IF(AND(COUNT(H~:J~)=3,MIN(H~:J~)>=0),AVERAGE(H~:J~),"")', num);
      const unregistered = ['C~','D~','N~','P~'].map(missing).join(',');
      const failed = 'AND(COUNT(G~)=1,G~>=0,COUNT(H~:J~)>0,OR(' +
        'AND(F~="不低于",MIN(H~:J~)<G~),AND(F~="不高于",MAX(H~:J~)>G~),' +
        'AND(F~="等于",OR(MIN(H~:J~)<>G~,MAX(H~:J~)<>G~))))';
      const ordinary = 'IF(OR(O~="退回",' + failed + '),"返样",IF(OR(' + unregistered + '),"待登记",' +
        'IF(F~="人工",IF(' + missing('M~') + ',"待描述",IF(O~="认可","达标","人工复核")),' +
        'IF(OR(COUNT(G~:J~)<4,F~=""),"待测",IF(OR(MIN(G~:J~)<0,AND(' + (percent ? 'TRUE()' : 'FALSE()') + ',MAX(G~:J~)>100),' +
        'NOT(OR(F~="等于",F~="不高于",F~="不低于"))),"核对输入","达标")))))';
      if (zeroTolerance(j)) {
        const first = 8 + (r - 8) * 3;
        cell(s, 'G' + r, 0);
        const defects = '测量明细!F' + first + ':F' + (first + 2);
        x('L', 'IF(OR(MAX(' + defects + ')>0,O~="退回"),"返样",IF(OR(COUNT(G~)<>1,G~<>0),"核对输入",' + ordinary + '))');
      } else {
        const high = percent ? 100 : 99999999;
        entry(s, 'G' + r, num, lim(high));
        x('L', 'IF(O~="退回","返样",IF(' + outside('G~', 0, high) + ',"核对输入",' + ordinary + '))');
      }
    }
  }
  entry(s, 'C8:C' + end);
  entry(s, 'D8:D' + end, null, ['自有样', '其他', ...codes].slice(0, 22));
  entry(s, 'O8:O' + end, null, ['认可', '退回', '待复核']);
  entry(s, 'P8:P' + end);
  entry(s, 'M8:N' + end);
  flag(s, 'L8:L' + end, 'OR(L8="返样",L8="核对输入")');
  testing20(w);
  s.freezePanes.freezeRows(7);
  const t = sheet(
    w,
    '对标方法',
    '工程对标',
    [30, 13, 34, 33, ...p.brands.map(() => 23)],
    12 + tests.length + p.variants.length,
  );
  remark(t, 5, source + ' 代表项');
  cell(t, 'D5', '仅对应列名所列代表规格，改选时按下方选项表核对。');
  ht(t, 5, 49);
  header(t, 7, ['参数', '单位', '开发约束', '操作方法', ...p.brands]);
  tests.forEach(([item, unit, target, how, rule, ...values], j) => {
    row(t, j + 8, [item, unit, target, how, ...values.map(brief)]);
    ht(t, j + 8, 58);
  });
  const start = 10 + tests.length;
  section(t, start, '分选项核对 · 只列该规格可以追溯的声明', col(p.brands.length + 4));
  header(t, start + 1, ['选项号', '口径', '原始选项', '本选项声明与依据', '元']);
  p.variants.forEach(([id, label, basis, amount], i) => {
    const r = start + 2 + i;
    const notes =
      Object.entries(op.spec[id] || {})
        .map(([title, v]) => title + ' ' + brief(v))
        .join(' / ') || '待核';
    row(t, r, [id, basis, label, notes, amount]);
    ht(t, r, Math.max(48, 18 * Math.ceil(Math.max(label.length, notes.length) / 13)));
    const g = t.getRange('B' + r + ':F' + r);
    g.format.wrapText = true;
    g.format.font = font;
    g.format.verticalAlignment = 'center';
    t.getRange('F' + r).setNumberFormat(money);
  });
}
function creative(w) {
  const s = sheet(w, '素材试验', '投放测试', [29, 20, 16, 16, 15, 15, 16, 16, 17, 16, 17, 17, 15], 26);
  remark(s, 5, '先填团队预设门槛，A 与 B 使用同一观察窗');
  row(s, 5, ['最低曝光/组', null, '最低支付/组', null, '退款率上限', null, '观察结束日', null], 2);
  entry(s, 'D5', count, lim(999999999, 1, true));
  entry(s, 'F5', count, lim(99999999, 1, true));
  entry(s, 'H5', pct, lim(1));
  entry(s, 'J5', datefmt, lim(90000, 1, true));
  header(s, 7, [
    '测试因素',
    '版本 A / B',
    '规格编号',
    '曝光',
    '点击',
    '加购',
    '支付单',
    '退款单',
    '推广费 ¥',
    '点击率',
    '千曝光加购',
    '退款率',
    '核对',
  ]);
  const prompts = ['主图', '详情首屏', '标题'];
  for (let i = 0; i < 6; i++) {
    const r = 8 + i;
    row(s, r, [prompts[Math.floor(i / 2)], i % 2 ? 'B' : 'A', op.code]);
    ht(s, r, 34);
    const x = (c, f, fmt) => calc(s, c + r, f.replaceAll('~', String(r)), fmt);
    const invalid = [...'EFGHI'].map(k => outside(k + '~', 0, 999999999, true)).concat(
      outside('J~'), outside('$D$5', 1, 999999999, true), outside('$F$5', 1, 99999999, true),
      outside('$H$5', 0, 1), outside('$J$5', 1, 90000, true),
      ['FE','GF','GE','HF','HE','IH'].map(([a,b]) => 'AND(COUNT(' + a + '~,' + b + '~)=2,' + a + '~>' + b + '~)'));
    x('N', 'IF(OR(' + invalid.join(',') + '),"核对数据",' +
      'IF(AND(COUNT(H~,I~,$H$5)=3,I~>H~*$H$5),"退款超限",' +
      'IF(OR(B~="",C~="",D~="",COUNT(E~:J~)<>6,COUNT($D$5,$F$5,$H$5,$J$5)<4),"待补",' +
      'IF(OR(E~<$D$5,H~<$F$5),"样本不足",IF(TODAY()<$J$5,"观察中","可复核")))))');
    // Each rate depends only on its own pair. N still guards the complete trial.
    for (const [c, numerator, denominator, fmt] of [
      ['K', 'F~', 'E~', pct],
      ['L', 'G~', 'E~', num],
      ['M', 'I~', 'H~', pct],
    ]) {
      const scale = c === 'L' ? '1000*' : '';
      x(c, `IF(OR(N~="核对数据",COUNT(${numerator},${denominator})<2,${denominator}<=0),"n.a.",${scale}${numerator}/${denominator})`, fmt);
    }
  }
  cell(s, 'L5', '版本固定先 A 后 B，规格须与 D3 一致');
  s.getRange('L5:N5').merge();
  entry(s, 'C8:C13', null, ['A', 'B']);
  entry(s, 'D8:D13', null, [op.code]);
  entry(s, 'E8:I13', count, lim(999999999, 0, true));
  entry(s, 'J8:J13', money, lim());
  flag(s, 'N8:N13', 'OR(N8="退款超限",N8="核对数据")');
  section(s, 15, '同规格比较', 'N');
  header(s, 16, [
    '测试因素',
    '千曝光加购差',
    '阶段提示',
    '同流量池',
    '同价格',
    '同观察窗',
    '只改一项',
    '复核人',
  ]);
  for (let i = 0; i < 3; i++) {
    let r = 17 + i,
      a = 8 + 2 * i,
      b = a + 1;
    cell(s, 'B' + r, prompts[i]);
    calc(
      s,
      'C' + r,
      'IF(AND(COUNT(L' + a + ':L' + b + ')=2,D' + a + '=D' + b + '),L' + b + '-L' + a + ',"")',
      num,
    );
    calc(s, 'D' + r, decide20(r, a, b));
  }
  cell(s, 'J16', '独立复测');
  cell(s, 'K16', '负责人审批');
  entry(s, 'J17:J19', null, ['未复测', '已复测']);
  entry(s, 'K17:K19', null, ['待核', '通过', '拒绝']);
  funnel20(w);
  entry(s, 'E17:H19', null, ['是', '否']);
  entry(s, 'I17:I19');
  flag(s, 'D17:D19', 'OR(D17="暂停投放",D17="指标冲突")');
  remark(s, 21, 'B 减 A。填投放漏斗后比较贡献，支付或成本恶化先复核。');
  ht(s, 21, 60);
  cell(s, 'C21', '全额退款单 ÷ 支付单');
  cell(s, 'F21', '千曝光加购按加购次数计算');
  ht(s, 5, 52);
  ht(s, 21, 61);
  const t = sheet(w, '创意清单', '素材方案', [36, 33, 33, 35, 24], 10);
  remark(t, 5, source + ' 上架前核对实拍');
  header(t, 7, ['候选标题', '首图方向', '详情首屏', '启用前提', '素材文件编号']);
  p.creative.forEach((a, i) => {
    row(t, 8 + i, a);
    ht(t, 8 + i, 68);
  });
  entry(t, 'F8:F10');
}
function launch(w) {
  const s = sheet(w, '上市进度', '上市管理', [29, 17, 16, 19, 16, 17, 33, 25, 33, 20], 15);
  row(s, 5, ['已完成阶段', null, '共计', null, '当前完成率', null, source]);
  calc(s, 'C5', 'COUNTIF(K8:K14,"完成")', count);
  calc(s, 'E5', 'COUNTA(B8:B14)', count);
  calc(s, 'G5', 'IF(E5=0,"n.a.",C5/E5)', pct);
  header(s, 7, [
    '阶段',
    '责任岗位',
    '负责人',
    '计划交期',
    '截止日',
    '执行状态',
    '任务与应交资料',
    '实际交付编号',
    '放行条件',
    '进度核对',
  ]);
  p.calendar.forEach(([stage, who, when, task, goal, rule], i) => {
    const r = 8 + i;
    row(s, r, [
      stage,
      who,
      null,
      when,
      null,
      '未开始',
      brief(task) + '\n提交 ' + brief(goal),
      null,
      rule,
    ]);
    ht(s, r, 82);
    calc(
      s,
      'K' + r,
      ('IF(B~="","",IF(G~="完成",IF(OR(' + missing('D~') + ',COUNT(F~)=0,' + outside('F~', 1, 90000, true) + ',' + missing('I~') + '),"补齐记录","完成"),IF(G~="受阻","受阻",IF(COUNT(F~)=0,"待排期",IF(F~<TODAY(),"逾期",IF(F~<TODAY()+8,"近期到期","未到期"))))))').replaceAll(
        '~',
        r,
      ),
    );
  });
  entry(s, 'D8:D14');
  entry(s, 'F8:F14', datefmt, lim(90000, 1, true));
  entry(s, 'G8:G14', null, ['未开始', '进行中', '受阻', '完成']);
  entry(s, 'I8:I14');
  flag(s, 'K8:K14', 'OR(K8="逾期",K8="受阻",K8="补齐记录")');
  flag(s, 'K8:K14', 'K8="近期到期"', '#FDF1D0', '#814B16');
  flag(s, 'B8:J14', '$K8="完成"', '#EEEFEF', '#48524F');
  const t = sheet(
    w,
    '经营复盘',
    '试销复盘',
    [28, 17, 15, 16, 15, 16, 16, 16, 17, 17, 17, 18, 17, 19, 17],
    22,
  );
  remark(t, 5, '前 3 行填第 7、14、30 天累计，勿求和');
  cell(t, 'C5', '金额为元');
  cell(t, 'D5', '回款已扣退款');
  cell(t, 'F5', '货值扣回收');
  cell(t, 'I5', '其他成本含物流、费率与退损');
  ht(t, 5, 42);
  header(t, 7, [
    '截至日',
    'SKU',
    '曝光',
    '支付单',
    '退款单',
    '净回款',
    '净货值',
    '其他成本',
    '推广费',
    '退款率',
    '贡献额',
    '千曝光贡献',
    '回款投产比',
    '目标千曝贡献',
    '核对',
  ]);
  for (let r = 8; r <= 21; r++) {
    const x = (c, f, fmt) => calc(t, c + r, f.replaceAll('~', r), fmt);
    x('K', 'IF(OR(COUNT(E~:F~)<2,E~<=0,F~<0,F~>E~),"n.a.",F~/E~)', pct);
    x('L', 'IF(OR(COUNT(G~:J~)<4,MIN(G~:J~)<0),"",G~-SUM(H~:J~))', money);
    x('M', 'IF(OR(COUNT(D~,L~)<2,D~<=0),"",L~/D~*1000)', money);
    x('N', 'IF(OR(COUNT(G~,J~)<2,J~<=0,G~<0),"n.a.",G~/J~)', '0.00"x"');
    // A partial cost sum can prove a loss, but never a profit. Keep L blank until all costs exist.
    const invalid = ['AND(COUNT(E~:F~)=2,F~>E~)', 'AND(COUNT(B~)=1,C~<>"",COUNTIFS($B$8:$B$21,B~,$C$8:$C$21,C~)>1)',
      outside('B~', 1, 90000, true), outside('D~', 1, 999999999, true),
      ...['E','F'].map(k => outside(k + '~', 0, 999999999, true)),
      ...['G','H','I','J','O'].map(k => outside(k + '~'))];
    x('P', 'IF(COUNTA(B~:J~,O~)=0,"",IF(OR(' + invalid.join(',') + '),"核对数据",' +
      'IF(AND(ISNUMBER(G~),ROUND(SUM(H~:J~)-G~,8)>0),"暂缓加投",' +
      'IF(OR(C~="",COUNT(B~,D~:J~,O~)<9),"待补",IF(M~>=O~,"贡献达标","暂缓加投")))))');
  }
  for (let r = 8; r <= 10; r++) cell(t, 'C' + r, op.code);
  review20(w);
  entry(t, 'B8:B21', datefmt, lim(90000, 1, true));
  entry(t, 'C8:C21');
  entry(t, 'D8:F21', count, lim(999999999, 0, true));
  entry(t, 'G8:J21', money, lim());
  entry(t, 'O8:O21', money, lim());
  flag(t, 'P8:P21', 'OR(P8="核对数据",P8="暂缓加投")');
  records(t, 'B7:P21', 'LaunchReview');
  t.freezePanes.freezeRows(7);
}
/*control*/
await fs.mkdir(dir, { recursive: true });
if (preview) await fs.mkdir(preview, { recursive: true });
for (const [i, fn] of [quote, sample, creative, launch, center].entries()) {
  if (p.requested && !p.requested.includes(p.tools[i])) continue;
  const w = Workbook.create({ defaultFont: 'Helvetica Neue' });
  fn(w);
  identity(w);
  w.recalculate();
  const file = path.join(dir, p.tools[i]);
  await (await SpreadsheetFile.exportXlsx(w)).save(file);
  const check = await SpreadsheetFile.importXlsx(await FileBlob.load(file));
  for (const [j, s] of check.worksheets.items.entries()) {
    const src = w.worksheets.getItemAt(j);
    if (src.name !== s.name || src.getRange('B2').values[0][0] !== s.getRange('B2').values[0][0])
      throw Error(s.name);
    const actual = await check.inspect({
      kind: 'table',
      range: s.name + '!B2:F10',
      include: 'values,formulas',
      tableMaxRows: 9,
      tableMaxCols: 5,
      maxChars: 1100,
    });
    if (!actual.ndjson.length) throw Error('表格空白');
    if (preview) {
      const blob = await check.render({
        sheetName: s.name,
        range:
          s.name === '经营总控'
            ? 'A1:I35'
            : 'A1:' +
              ({
                供应商报价: 'F40',
                方案与阶梯: 'I24',
                物料核价: 'J14',
                库存现金: 'F28',
                样品实测: 'P15',
                对标方法: 'J13',
                测量明细: 'O16',
                缺陷与耗时: 'M21',
                素材试验: 'N21',
                创意清单: 'F11',
                投放漏斗: 'O15',
                上市进度: 'K14',
                经营复盘: 'P12',
                阶段复盘: 'O12',
                假设回测: 'K11',
              }[s.name] || 'J16'),
        scale: 0.78,
        format: 'png',
      });
      await fs.writeFile(
        path.join(preview, i + '-' + j + '.png'),
        new Uint8Array(await blob.arrayBuffer()),
      );
    }
  }
  const scan = await check.inspect({
    kind: 'match',
    searchTerm: '#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!|#SPILL!|#CALC!',
    options: { useRegex: true, maxResults: 4 },
  });
  if (/#REF!|#DIV\/0!|#VALUE!|#NAME\?|#N\/A|#NUM!|#NULL!/.test(scan.ndjson))
    throw Error(scan.ndjson.slice(0, 500));
}
