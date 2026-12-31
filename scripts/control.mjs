// Additional schedules appended to the workbook builder by launch.py.
// All dependencies point to a sheet in the current file.
function costing20(w) {
  const t = sheet(w, '方案与阶梯', '配置试算', [30, 18, 18, 18, 21, 20, 20, 30], 25);
  remark(t, 5, '不同方案单独测算，每单一件');
  ht(t, 5, 48);
  ht(t, 24, 62);
  cell(t, 'E5', '非货成本含推广、退损、模具分摊');
  cell(t, 'I5', '留存率按 1 减全额退款率输入');
  header(t, 7, [
    '我方方案',
    '对标号',
    '计划实收价',
    '留存率',
    '含税货值',
    '单笔非货成本',
    '预计贡献',
    '配置与价格依据',
  ]);
  p.concepts.forEach(([order, name, parts], i) => {
    const r = i + 8;
    row(t, r, [name, p.conceptRefs[i], null, null, null, null, null, brief(parts)]);
    ht(t, r, 68);
    calc(
      t,
      'H' + r,
      'IF(OR(COUNT(D~:G~)<4,E~<=0,E~>1,MIN(D~:G~)<0),"",(D~-F~)*E~-G~)'.replaceAll('~', r),
      money,
    );
  });
  // C is source evidence. Only the planned price and costs are inputs.
  entry(t, 'D8:D10', money, lim());
  entry(t, 'E8:E10', pct, lim(1));
  entry(t, 'F8:G10', money, lim());
  section(t, 12, '供应商阶梯报价', 'I');
  header(t, 13, [
    '供应商',
    '最低件数',
    '未税单价',
    '税率',
    '含税单价',
    '交期（天）',
    '质量复核',
    '单号与有效期',
  ]);
  for (let i = 0; i < 9; i++) {
    const r = 14 + i,
      c = 'CDE'[Math.floor(i / 3)];
    calc(t, 'B' + r, 'IF(供应商报价!' + c + '7="","",供应商报价!' + c + '7)');
    calc(t, 'F' + r, 'IF(COUNT(C~:E~)<3,"",D~*(1+E~))'.replaceAll('~', r), money);
  }
  entry(t, 'C14:C22', count, lim(999999, 1, true));
  entry(t, 'D14:D22', money, lim());
  entry(t, 'E14:E22', pct, lim(1));
  entry(t, 'G14:G22', count, lim(999, 0, true));
  entry(t, 'H14:H22', null, ['待核', '通过', '退回']);
  entry(t, 'I14:I22');
  remark(t, 24, '先按起订与质量选档，再把同一含税口径录入供应商报价。');
  const b = sheet(w, '物料核价', '物料与加工', [31, 29, 25, 13, 16, 15, 17, 24, 26], 10 + op.bom.length);
  remark(b, 5, '只核对整件含税价，不重复叠加');
  cell(b, 'C5', '包装单列，核对是否已含');
  header(b, 7, [
    '部件',
    '材料及工艺',
    '成本驱动',
    '单件用量',
    '含税单价',
    '单件加工',
    '单件小计',
    '实物核验',
    '拒收项',
  ]);
  op.bom.forEach(([part, m, reason, how, no], i) => {
    let r = i + 8;
    row(b, r, [part, m, reason, null, null, null, null, how, no]);
    ht(b, r, 52);
    calc(b, 'H' + r, 'IF(COUNT(E~:G~)<3,"",E~*F~+G~)'.replaceAll('~', r), money);
  });
  const end = 7 + op.bom.length;
  entry(b, 'E8:E' + end, num, lim());
  entry(b, 'F8:G' + end, money, lim());
  section(b, end + 1, '单件核价含包装', 'J');
  calc(
    b,
    'H' + (end + 1),
    'IF(COUNT(H8:H' + end + ')=' + op.bom.length + ',SUM(H8:H' + end + '),"")',
    money,
  );
  const v = sheet(w, '库存现金', '资金与周转', [32, 18, 18, 18, 48], 32);
  remark(v, 5, '统一销量假设，分开看三家现金压力');
  header(v, 6, ['单件发货 · 元', '甲', '乙', '丙', '填报口径']);
  const labels = [
    ['预付比例', '余款按发货前付清估算'],
    ['生产天数', '从预付算起'],
    ['在途天数', '从工厂到可销售库存'],
    ['平台回款天数', '从首单到可动用资金'],
    ['预计日均支付单', '不含退回再售，三家共用'],
    ['清仓单件净回收', '已扣清仓支出，三家共用'],
    ['观察天数', '统一的首批销售窗口'],
    ['最大可承受损失', '试错上限由经营负责人填入'],
    ['资金状态', '报价无效、条件缺失或超预算须复核'],
    ['预付款与开模', '模具全额预付'],
    ['尾款金额', '按货款余下比例'],
    ['首笔回款前天数', '生产、运输、平台结算合计'],
    ['库存覆盖天数', '首批件数 ÷ 日均支付单'],
    ['回款前占款估计', '货值、模具及回款前已付的包装物流和获客'],
    ['窗口剩余件数', '支付封顶首批件数，含退回未再售，余量向上取整'],
    ['清仓货损', '出厂价超过清仓净回收部分'],
    ['减半销量下剩余', '含退款回库未再售。退损另计，避免重复计费'],
    ['压力损失估计', '余货按清仓价计损。模具分摊与负贡献按支付计'],
    ['推广涨 20% 后贡献', '其他条件同报价'],
    ['退款率增 5 点后贡献', '超过或等于 100% 不估计'],
    ['补货提醒点（件）', '生产和运输期间的预估销量，不含安全库存'],
    ['余货处理', '仅用于试销预算复核，不代替实际现金流水'],
    ['可用现金（选填）', '填甲列后与占款比较，未填仅核损失上限'],
    ['现金缺口', '占款超过可用现金的部分，未提供不估算'],
    ['半速情景支付件数', '封顶首批件数，不含再售'],
    ['半速情景退回件数', '按退款率估计，假设全部可回收、未再售'],
  ];
  labels.forEach(([x, y], i) => {
    cell(v, 'B' + (7 + i), x);
    cell(v, 'F' + (7 + i), y);
    ht(v, 7 + i, 33);
  });
  for (const c of 'CDE') {
    const a = (r, f, fmt) => calc(v, c + r, f.replaceAll('~', c), fmt);
    entry(v, c + 7, pct, lim(1));
    entry(v, c + '8:' + c + '10', count, lim(9999, 0, true));
    for (const r of [11, 12, 13, 14]) {
      const fmt = r === 13 ? count : r === 11 ? num : money;
      if (c === 'C') entry(v, c + r, fmt, lim(99999999, r === 11 || r === 13 ? 1 : 0, r === 13));
      else a(r, 'IF(COUNT(C' + r + ')=0,"",C' + r + ')', fmt);
    }
    const ready = 'AND(供应商报价!~27="可计算",COUNT(~7:~14)=8,MIN(~7:~14)>=0,~7<=1,~11>0,~13>0)';
    const f = (i, x, fmt = money) => a(i, 'IF(' + ready + ',' + x + ',"")', fmt);
    if (c === 'C') entry(v, 'C29', money, lim());
    else a(29, 'IF(COUNT(C29)=1,C29,"")', money);
    a(15, 'IF(' + ready + ',IF(OR(~24>~14,AND(COUNT(~30)=1,~30>0)),"超出上限",IF(AND(C29<>"",OR(COUNT(C29)=0,C29<0)),"待补","预算内")),"待补")');
    f(16, '供应商报价!~35*~7+供应商报价!~19');
    f(17, '供应商报价!~35*(1-~7)');
    f(18, 'SUM(~8:~10)', count);
    f(19, '供应商报价!~24/~11', num);
    f(20, '供应商报价!~36+MIN(供应商报价!~24,~10*~11)*(供应商报价!~14+供应商报价!~18)');
    // Returned units still tie up stock. Tooling and paid order costs stay on gross orders.
    f(21, '供应商报价!~24-INT(ROUND(MIN(供应商报价!~24,~13*~11)*(1-供应商报价!~16),8))', count);
    f(22, '~21*MAX(0,供应商报价!~13-~12)');
    f(30, 'IF(COUNT(~29)=1,MAX(0,~20-~29),"")');
    f(31, 'MIN(供应商报价!~24,~13*~11*0.5)', num);
    f(32, '~31*供应商报价!~16', num);
    f(23, '供应商报价!~24-INT(ROUND(~31-~32,8))', count);
    f(
      24,
      '~23*MAX(0,供应商报价!~13-~12)+MAX(0,供应商报价!~19-~31*供应商报价!~29)+~31*MAX(0,-供应商报价!~32)',
    );
    f(25, '供应商报价!~32-0.2*供应商报价!~18');
    f(
      26,
      'IF(供应商报价!~16>=0.95,"待核",供应商报价!~32-0.05*((供应商报价!~11-供应商报价!~12)*(1-供应商报价!~15)+供应商报价!~17-供应商报价!~13))',
    );
    f(27, 'ROUNDUP((~8+~9)*~11,0)', count);
    a(28, 'IF(~15="待补","待核",IF(~15="超出上限","缩量或暂停",IF(~21>0,"核清仓计划","结合实销评审")))');
  }
  flag(v, 'C15:E15', 'C15="超出上限"');
}
// Critical defect counts have a fixed acceptance limit, independent of user input.
function zeroTolerance(i) {
  const [name,unit,,,rule] = p.bench[i];
  return op.critical.includes(name) && rule === '等于' && ['处','次','个'].includes(unit);
}
function testing20(w) {
  const end = 7 + p.bench.length * 9;
  const s = sheet(w, '测量明细', '三轮原始量', [29, 15, 14, 25, 16, 24, 16, 16, 16, 18, 32, 19, 18, 34], end);
  remark(s, 5, '数值项目从此表回算，人工项写到样品实测');
  cell(s, 'E5', '百分比为量一 ÷ 量二 × 100');
  cell(s, 'H5', '关键缺陷的观察量必须大于零');
  cell(s, 'L5', '同件同条件。百分比须核平残留和另计损耗。');
  header(s, 7, [
    '参数',
    '参照',
    '轮次',
    '量一定义',
    '量一',
    '量二定义',
    '量二',
    '计算',
    '结果',
    '残留重 g',
    '固定条件与记录',
    '质量核对',
    '另计损耗 g',
    '损耗原因与凭证',
  ]);
  op.measure.forEach(([item, one, two, how, cond], i) => {
    for (let j = 0; j < 9; j++) {
      const r = 8 + 9 * i + j,
        base = 8 + 3 * i + Math.floor(j / 3);
      row(s, r, [item, null, (j % 3) + 1, one, null, two, null, how, null, null, cond]);
      ht(s, r, 36);
      calc(s, 'C' + r, '样品实测!D' + base);
      if (how !== '定性') {
        entry(s, 'F' + r, num, lim());
        entry(s, 'H' + r, num, zeroTolerance(i) ? lim(99999999, 1, two.includes('位置数')) : lim());
        if (how === '百分比') {
          entry(s, 'K' + r, num, lim());
          entry(s, 'N' + r, num, lim());
          entry(s, 'O' + r);
          const balance = 'IF(COUNT(J~)<>1,"核对输入",IF(OR(AND(N~<>"",COUNT(N~)<>1),N~<0,' +
            'ROUND(F~+K~+SUM(N~)-H~,8)<>0,AND(N~>0,' + missing('O~') + ')),"待核损耗","已核平"))';
          calc(s, 'M' + r, balance.replaceAll('~', r));
        }
        const fn = {
          读数: zeroTolerance(i)
            ? (two.includes('位置数') ? 'IF(AND(H~>=1,INT(H~)=H~),F~,"")' : 'IF(H~>=1,F~,"")')
            : 'F~',
          求和: 'F~+H~',
          差值: 'F~-H~',
          百分比: 'IF(OR(H~<=0,COUNT(K~)<>1,K~<0,ROUND(F~+K~-H~,8)>0),"",100*F~/H~)',
        }[how];
        calc(s, 'J' + r, ('IF(OR(COUNT(F~,H~)<>2,MIN(F~,H~)<0),"",' + fn + ')').replaceAll('~', r), num);
      } else cell(s, 'J' + r, '人工');
    }
  });
  flag(s, 'M8:M' + end, 'M8="待核损耗"');
  s.freezePanes.freezeRows(7);
  const t = sheet(w, '缺陷与耗时', '整改复核', [28, 17, 17, 16, 16, 16, 16, 16, 17, 24, 23, 23], 30);
  remark(t, 5, '优先检查关键缺陷，隔离异常样品');
  header(t, 7, [
    '样品号',
    '修订版',
    '缺陷与位置',
    '照片号',
    '原因',
    '整改',
    '整改前',
    '整改后',
    '复核人',
    '复核状态',
    '日期',
    '处置',
  ]);
  entry(t, 'B8:J13');
  entry(t, 'K8:K13', null, ['隔离', '返样', '通过']);
  entry(t, 'L8:L13', datefmt, lim(90000, 1, true));
  for (let r = 8; r <= 13; r++)
    calc(
      t,
      'M' + r,
      ('IF(COUNTA(B~:L~)=0,"",IF(OR(K~="隔离",K~="返样"),"暂停",IF(AND(K~="通过",' +
        'COUNT(L~)=1,NOT(' + outside('L~', 1, 90000, true) + '),NOT(OR(' + [...'BCDEFGHIJ'].map(c => missing(c + '~')).join(',') +
        '))),"关闭","待复核")))').replaceAll('~', r),
    );
  section(t, 15, '分段耗时 · 秒', 'M');
  header(t, 16, ['样品号', '轮次', ...op.process, '总秒数', '返工次数', '耗材或工具', '条件', '记录人']);
  for (let r = 17; r <= 25; r++) {
    cell(t, 'C' + r, 1 + ((r - 17) % 3));
    calc(t, 'I' + r, 'IF(OR(B~="",COUNT(D~:H~)<5),"",SUM(D~:H~))'.replaceAll('~', r), num);
  }
  entry(t, 'B17:B25');
  entry(t, 'D17:H25', num, lim());
  entry(t, 'J17:J25', count, lim(9999, 0, true));
  entry(t, 'K17:M25');
}
function funnel20(w) {
  const s = sheet(
    w,
    '投放漏斗',
    '流量到贡献',
    [26, 14, 16, 17, 18, 18, 17, 17, 17, 18, 18, 18, 18, 21],
    19,
  );
  remark(s, 5, '确认收货与退款可重叠，勿重复扣减');
  cell(s, 'D5', '净回款已扣退款');
  cell(s, 'E5', '净成本不含推广费');
  cell(s, 'K5', '收入减成本和推广费');
  ht(s, 5, 54);
  header(s, 7, [
    '测试',
    '版本',
    '确认收货单',
    '净回款',
    '净成本',
    '点击成本',
    '加购成本',
    '支付获客费',
    '千曝支付',
    '贡献额',
    '千曝贡献',
    '点击支付率',
    '千曝净成交',
    '资料状态',
  ]);
  entry(s, 'D8:D13', count, lim(999999999, 0, true));
  entry(s, 'E8:F13', money, lim());
  for (let r = 8; r <= 13; r++) {
    const x = (c, f, fmt = money) =>
      calc(s, c + r, f.replaceAll('~', r).replaceAll('@', '素材试验!'), fmt);
    x('B', '@B~', null);
    x('C', '@C~', null);
    for (const [c, f] of [
      ['G', 'F'],
      ['H', 'G'],
      ['I', 'H'],
    ])
      x(c, 'IF(OR(COUNT(@J~,@' + f + '~)<2,@' + f + '~<=0),"",@J~/@' + f + '~)');
    x('J', 'IF(OR(COUNT(@H~,@E~)<2,@E~<=0),"",1000*@H~/@E~)', num);
    x(
      'O',
      'IF(OR(' + [outside('D~', 0, 999999999, true), outside('E~'), outside('F~'),
        'AND(COUNT(D~,@H~)=2,D~>@H~)', 'AND(COUNT(@E~)=1,@E~<=0)'].join(',') +
        '),"核对",IF(OR(COUNT(D~:F~)<3,COUNT(@J~,@E~,@H~)<3),"待补","已填"))',
      null,
    );
    x('K', 'IF(AND(COUNT(E~,F~,@J~)=3,MIN(E~,F~,@J~)>=0),E~-F~-@J~,"")');
    x('L', 'IF(AND(COUNT(K~,@E~)=2,@E~>0),K~/@E~*1000,"")');
    x('M', 'IF(OR(COUNT(@H~,@F~)<2,@F~<=0),"",@H~/@F~)', pct);
    x('N', 'IF(O~="已填",E~/@E~*1000,"")');
  }
  remark(s, 15, '先看支付效率与获客，再看贡献和千曝加购。');
  cell(s, 'D15', '观察窗内不放量');
  cell(s, 'K15', '判断回写至素材试验');
  ht(s, 15, 55);
}
// Count stripped characters once each. A constant array avoids deeply nested SUBSTITUTE calls.
const invisible = [
  [0x20], [0x7f,0xa0], [0xad], [0x34f], [0x61c], [0x115f,0x1160], [0x1680], [0x17b4,0x17b5],
  [0x180b,0x180f], [0x2000,0x200f], [0x2028,0x202f], [0x205f,0x206f], [0x2800], [0x3000],
  [0x3164], [0xfe00,0xfe0f], [0xfeff], [0xffa0], [0xfff0,0xfffb],
  [0x1bca0,0x1bca3], [0x1d173,0x1d17a], [0xe0001], [0xe0020,0xe007f], [0xe0100,0xe01ef],
].flatMap(([a,b = a]) => Array.from({length:b-a+1}, (_,i) => '"' + String.fromCodePoint(a+i) + '"')).join(',');
function missing(cell) {
  const raw = 'CLEAN(' + cell + ')';
  return 'IF(ISNUMBER(' + cell + '),FALSE(),LEN(' + raw + ')=SUMPRODUCT(LEN(' + raw +
    ')-LEN(SUBSTITUTE(' + raw + ',BlankCodes,""))))';
}
function decide20(r, a, b) {
  const x = '投放漏斗!';
  // Compare a metric only when both values are known. A missing cost is not zero.
  const less = (good, bad) => ['J', 'I', 'L'].map(col => {
    const ref = x + col;
    return `AND(COUNT(${ref}${a}:${col}${b})=2,${ref}${good}${col === 'I' ? '>' : '<'}${ref}${bad})`;
  }).join(',');
  // Formula blanks are empty. A recorded zero starts a group (12 trial + 7 review + 6 financial inputs).
  const idle = `COUNTBLANK(E${a}:J${b})+COUNTBLANK(E${r}:K${r})+COUNTBLANK(投放漏斗!D${a}:F${b})=25`;
  const comparable = 'AND(C' + a + '="A",C' + b + '="B",D' + a + '=$D$3,D' + b +
    '=$D$3,COUNTIF(E' + r + ':H' + r + ',"是")=4)';
  const either = value => 'OR(N' + a + '="' + value + '",N' + b + '="' + value + '")';
  const margin = x + 'L' + a + ':L' + b;
  // Unknown costs are nonnegative. Test the upper bound without filling in K or L.
  const nonpositive = i =>
    `AND(COUNT(E${i},投放漏斗!E${i})=2,E${i}>0,投放漏斗!E${i}>=0,` +
    `投放漏斗!E${i}<=SUM(投放漏斗!F${i},J${i}))`;
  const rules = [
    [idle, '"未启动"'],
    ['K' + r + '="拒绝"', '"暂停投放"'],
    [either('退款超限'), '"暂停投放"'],
    [either('核对数据'), '"核对数据"'],
    ['NOT(' + comparable + ')', '"待核对"'],
    [`AND(${nonpositive(a)},${nonpositive(b)})`, '"暂停投放"'],
    ['OR(' + x + 'O' + a + '="核对",' + x + 'O' + b + '="核对")', '"核对数据"'],
    [`AND(ISNUMBER(C${r}),OR(AND(C${r}>0,OR(${less(b,a)})),AND(C${r}<0,OR(${less(a,b)}))))`, '"指标冲突"'],
    [either('待补'), '"待核对"'],
    [either('样本不足'), '"样本不足"'],
    [either('观察中'), '"继续观察"'],
    [missing('I' + r), '"待核对"'],
    ['COUNT(' + margin + ')<2', '"待补利润"'],
    ['OR(' + x + 'O' + a + '<>"已填",' + x + 'O' + b + '<>"已填")', '"待核对"'],
    ['OR(C' + r + '=0,' + x + 'L' + a + '=' + x + 'L' + b + ')',
      'IF(AND(J' + r + '="已复测",K' + r + '="通过"),"无明确优势","待核对")'],
    ['AND(J' + r + '="已复测",K' + r + '="通过")', 'IF(C' + r + '>0,"扩大测试 B","扩大测试 A")'],
  ];
  return rules
    .reverse()
    .reduce(
      (acc, [test, yes]) => 'IF(' + test + ',' + yes + ',' + acc + ')',
      'IF(C' + r + '>0,"复测 B","复测 A")',
    );
}
function review20(w) {
  const s = sheet(
    w,
    '阶段复盘',
    '7 / 14 / 30 天',
    [25, 16, 16, 16, 18, 17, 16, 20, 20, 18, 17, 18, 23, 18],
    18,
  );
  remark(s, 5, '各行是截至当日的累计数，不相加');
  cell(s, 'E5', '库存为期末件数');
  cell(s, 'H5', '计划与实际均按支付单');
  ht(s, 5, 49);
  header(s, 7, [
    '节点',
    '目标支付',
    '实际支付',
    '完成率',
    '目标贡献额',
    '实际贡献额',
    '贡献差',
    '退款主因',
    '期末库存',
    '补货点',
    '千曝贡献',
    '目标千曝',
    '建议',
    '本期资料',
  ]);
  for (const [i, day] of [7, 14, 30].entries()) {
    const r = i + 8;
    cell(s, 'B' + r, '第 ' + day + ' 天');
    const x = (c, f, fmt = money) =>
      calc(s, c + r, f.replaceAll('~', r).replaceAll('@', '经营复盘!'), fmt);
    for (const [a, b] of [
      ['D', 'E'],
      ['G', 'L'],
      ['L', 'M'],
      ['M', 'O'],
    ])
      x(a, 'IF(COUNT(@' + b + '~)=1,@' + b + '~,"")', a === 'D' ? count : money);
    x('E', 'IF(OR(COUNT(C~:D~)<>2,C~<=0),"",D~/C~)', pct);
    x('H', 'IF(COUNT(F~:G~)=2,G~-F~,"")');
    // A stop and missing evidence can coexist. A later success only clears a fully documented history.
    const prior = r - 1;
    const invalid = ['@P~="核对数据"', '@C~<>$D$3',
      outside('C~', 1, 999999, true), outside('F~'),
      outside('J~', 0, 9999999, true), outside('K~', 0, 9999999, true)];
    if (i) {
      invalid.push('N' + prior + '="核对数据"');
      for (const col of ['B', 'D', 'E', 'F']) {
        const history = '@' + col + '8:' + col + prior;
        const current = '@' + col + '~';
        const op = col === 'B' ? '<=' : '<';
        invalid.push('AND(ISNUMBER(' + current + '),COUNT(' + history + ')>0,' + current + op + 'MAX(' + history + '))');
      }
    }
    const incomplete = ['COUNT(C~,D~,F~,G~,J~,K~,L~,M~)<8', missing('I~'),
      'COUNT(@B~,@D~:J~,@O~)<9'];
    x('O', 'IF(OR(' + incomplete.join(',') + '),"待补","齐全")', null);
    const pending = i ? 'IF(N' + prior + '="暂停加投","暂停加投","待补")' : '"待补"';
    const status = 'IF(OR(' + invalid.join(',') + '),"核对数据",' +
      'IF(OR(AND(COUNT(G~)=1,G~<0),@P~="暂缓加投"),"暂停加投",' +
      'IF(COUNTIF($O$8:O~,"待补")>0,' + pending + ',IF(OR(D~<C~,G~<F~),"复核或改款",IF(J~<=K~,"补货评审","继续观察")))))';
    x('N', status, null);
    ht(s, r, 47);
  }
  flag(s, 'O8:O10', 'O8="待补"');
  entry(s, 'C8:C10', count, lim(999999, 1, true));
  entry(s, 'F8:F10', money, lim());
  entry(s, 'I8:I10');
  entry(s, 'J8:K10', count, lim(9999999, 0, true));
  remark(s, 12, '经营复盘前 3 行按截至日填写，自第 4 行起单列其他周期。');
  cell(s, 'D12', '没有退款请填无');
  cell(s, 'I12', '补货前核现金压力与返样状态');
  ht(s, 12, 72);
  const t = sheet(
    w,
    '假设回测',
    '回测与处置',
    [32, 31, 24, 23, 29, 26, 26, 19, 20, 21],
    9 + op.learn.length,
  );
  remark(t, 5, '逐项填写结果，禁止自动判定为有效');
  header(t, 7, [
    '原始假设',
    '试验',
    '主指标',
    '保护指标',
    '继续条件',
    '退出动作',
    '实际结果与证据',
    '判断',
    '责任人',
    '复核日',
  ]);
  op.learn.forEach((a, i) => {
    row(t, i + 8, a);
    ht(t, i + 8, 74);
  });
  const last = 7 + op.learn.length;
  entry(t, 'H8:H' + last);
  entry(t, 'I8:I' + last, null, ['成立', '不成立', '继续验证', '暂停']);
  entry(t, 'J8:J' + last);
  entry(t, 'K8:K' + last, datefmt, lim(90000, 1, true));
}
function identity(w) {
  // One shared constant keeps multi-field checks below Excel's formula length limit.
  w.names.add('BlankCodes', '={' + invisible + '}');
  for (const s of w.worksheets.items) {
    row(s, 3, [project, op.code, op.revision, 'V2.0.5'], 2);
    s.getRange('C3:F3').format.font = { ...font, size: 9, color: '#346555' };
    ht(s, 3, 31);
  }
}
function center(w) {
  const s = sheet(w, '经营总控', '经营总控', [31, 21, 22, 24, 27, 31, 31, 31], 39);
  quote(w);
  sample(w);
  creative(w);
  launch(w);
  cell(s, 'B5', '主审供应商');
  cell(s, 'C5', '甲');
  entry(s, 'C5', null, ['甲', '乙', '丙']);
  cell(s, 'D5', '主推参照');
  calc(s, 'E5', '供应商报价!C8');
  cell(s, 'F5', '只填写黄色区域');
  cell(s, 'G5', '结论仅供内部评审');
  cell(s, 'H5', '先复制再填写，保留空白原件');
  ht(s, 5, 38);
  section(s, 7, '先看阻断条件', 'I');
  const item = (r, name, eq, how, fmt) => {
    cell(s, 'B' + r, name);
    calc(s, 'C' + r, eq, fmt);
    s.getRange('D' + r + ':I' + r).merge();
    cell(s, 'D' + r, how);
    ht(s, r, 34);
  };
  const pick = (sheet, n) =>
    'IF(AND($C$5<>"甲",$C$5<>"乙",$C$5<>"丙"),"请选择供应商",IF($C$5="甲",' +
    sheet +
    '!C' +
    n +
    ',IF($C$5="乙",' +
    sheet +
    '!D' +
    n +
    ',' +
    sheet +
    '!E' +
    n +
    ')))';
  const selected = (name, label, r, how, fmt) =>
    item(
      name,
      label,
      fmt
        ? 'IF(OR(C8="贡献达标",C8="暂缓下单"),' + pick('供应商报价', r) + ',"")'
        : pick('供应商报价', r),
      how,
      fmt,
    );
  selected(8, '报价判断', 37, '只改主审供应商即可切换。参考售价可覆盖，三家必须对同一规格询价。');
  selected(9, '每单贡献（元）', 32, '确认收入扣除货值、履约、平台费、退损、开模分摊与推广。', money);
  item(10, '半速销售预算', pick('库存现金', 15), '含退回未再售。库存现金 C29 未填时仅核损失，不代表现金充足。');
  const refs = op.measure.map((x, i) => '样品实测!L' + (8 + i * 3));
  const blocked = refs.map((x) => x + '="返样"').concat(['COUNTIF(缺陷与耗时!M8:M13,"暂停")>0']);
  const full = refs.map(
    (x, i) =>
      'AND(' + x + '="达标",样品实测!D' + (8 + i * 3) + '="自有样",样品实测!P' + (8 + i * 3) + '=$E$3)',
  );
  item(
    11,
    '自有样验收',
    'IF(OR(' +
      blocked.join(',') +
      '),"返样",IF(AND(' +
      full.join(',') +
      ',COUNTIF(缺陷与耗时!M8:M13,"待复核")=0),"通过","待补测"))',
    '定性项需填观察、测试人与复核决定。出现关键缺陷先隔离，不能被其他读数抵消。',
  );
  item(12, '主图试验', '素材试验!D17', '同时核查素材试验 D17:D19。任一已启动组的风险未核清，先复核投放。');
  item(
    13,
    '已核阶段数',
    '上市进度!C5',
    '立项至复盘共七阶段。填负责人、交付编号、日期后才计完成。',
    count,
  );
  item(
    14,
    '最近复盘',
    [8,9,10].reduce((fallback, r) =>
      // Ten actual input cells. COUNTBLANK excludes formulas returning empty text but keeps real zeroes active.
      'IF(COUNTBLANK(经营复盘!B' + r + ')+COUNTBLANK(经营复盘!D' + r + ':J' + r + ')' +
      '+COUNTBLANK(阶段复盘!I' + r + ':J' + r + ')<10,阶段复盘!N' + r + ',' + fallback + ')', '"待填"'),
    '按 7、14、30 天填报。逐期核对阶段复盘 O 列，历史缺项不得提交。',
  );
  item(
    15,
    '建议动作',
    'IF(OR(C11="返样",C8="暂缓下单",C10="超出上限",C14="暂停加投",C14="核对数据",COUNTIF(素材试验!D17:D19,"核对数据")>0,COUNTIF(素材试验!D17:D19,"暂停投放")>0,COUNTIF(上市进度!G8:G14,"受阻")>0,COUNTIF(假设回测!I8:I' +
      (7 + op.learn.length) +
      ',"暂停")>0),"暂停投入",IF(OR(COUNTIF(素材试验!D17:D19,"指标冲突")>0,COUNTIF(素材试验!D18:D19,"未启动")+COUNTIF(素材试验!D18:D19,"扩大测试*")+COUNTIF(素材试验!D18:D19,"无明确优势")<2),"复核投放",IF(OR(C8<>"贡献达标",C10<>"预算内",C11<>"通过"),"补证与试样",IF(AND(ISNUMBER(C26),C26=0),"复核评分",IF(OR(C26="待补证",C13<7,C14<>"补货评审",LEFT(C12,4)<>"扩大测试"),"小批验证","提交补货评审")))))',
    op.block,
  );
  tint(s, 'B15:I15', band);
  bold(s, 'B15:I15');
  flag(s, 'C15', 'OR(C15="暂停投入",C15="复核投放")');
  section(s, 17, '机会评分 · 人工复核', 'I');
  header(s, 18, [
    '维度',
    '权重',
    '评分 0–5',
    '证据单号',
    '加权得分',
    '已有依据',
    '待补项',
    '对决策的影响',
  ]);
  op.market.forEach(([x, weight, v, need, reason], i) => {
    let r = i + 19;
    row(s, r, [x, +weight / 100, null, null, null, brief(v), need, reason]);
    ht(s, r, 58);
    calc(
      s,
      'F' + r,
      ('IF(AND(COUNT(D~)=1,D~>=0,D~<=5,INT(D~)=D~,NOT(' + missing('E~') + ')),C~*D~*20,"")').replaceAll('~', r),
      num,
    );
  });
  s.getRange('C19:C25').setNumberFormat(pct);
  entry(s, 'D19:D25', count, lim(5, 0, true));
  entry(s, 'E19:E25');
  item(
    26,
    '加权机会 / 100',
    'IF(AND(COUNT(F19:F25)=7,ABS(SUM(C19:C25)-1)<0.00001),SUM(F19:F25),"待补证")',
    '0 为不具备条件，3 为有初步证据，5 为已验证。总分为零先复核，单据号不能为空白。',
  );
  section(s, 28, '填写次序', 'I');
  [
    ['01 询价', '供应商报价统一规格和实收条件，甲列黄色区域为共用输入。方案与阶梯页另列试价。'],
    ['02 验样', '测量明细录入三轮原始量。样品实测填编号、标准、结论和责任人，缺陷与耗时追踪整改。'],
    ['03 投放', '填写素材试验与投放漏斗。净回款已扣退款，净成本不含推广。同条件双亏先停投，即使样本不足。'],
    ['04 复盘', '按截止日记录经营数据，对照阶段目标和库存，填写假设回测。'],
    ['05 回看', '完整重算并保存，选取此总控工作簿导入 HTML。报价和选项请核对批次。'],
  ].forEach(([a, b], i) => {
    cell(s, 'B' + (29 + i), a);
    s.getRange('C' + (29 + i) + ':I' + (29 + i)).merge();
    cell(s, 'C' + (29 + i), b);
    ht(s, 29 + i, 33);
  });
  cell(s, 'B35', '来源快照');
  s.getRange('C35:I35').merge();
  cell(s, 'C35', p.snapshot);
  s.freezePanes.freezeRows(5);
}
