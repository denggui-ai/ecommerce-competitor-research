// Read only local XLSX caches. No formulas, markup, links or code are evaluated.
async function summary20(file) {
  const requireOk = (ok) => {
    if (!ok) throw Error('invalid');
  };
  requireOk(file && /\.xlsx$/i.test(file.name) && file.size <= 5e6 && file.size >= 22);
  const raw = new Uint8Array(await file.arrayBuffer()),
    dv = new DataView(raw.buffer),
    u16 = (i) => dv.getUint16(i, true),
    u32 = (i) => dv.getUint32(i, true),
    text = (b) => new TextDecoder('utf-8', { fatal: true }).decode(b);
  let end = raw.length - 22;
  while (end >= 0 && end >= raw.length - 65557 && u32(end) !== 0x06054b50) end--;
  requireOk(end >= 0 && u32(end) === 0x06054b50 && u16(end + 20) + end + 22 === raw.length);
  const count = u16(end + 10),
    entries = new Map();
  let pos = u32(end + 16),
    sum = 0;
  requireOk(count <= 200 && pos + u32(end + 12) === end);
  for (let i = 0; i < count; i++) {
    requireOk(u32(pos) === 0x02014b50 && !(u16(pos + 8) & 1));
    const n = u16(pos + 28),
      name = text(raw.slice(pos + 46, pos + 46 + n));
    sum += u32(pos + 24);
    requireOk(
      !entries.has(name) &&
        !/(vbaProject|externalLinks|embeddings|\.bin$|\.\.)/i.test(name) &&
        sum <= 25e6,
    );
    entries.set(name, pos);
    pos += 46 + n + u16(pos + 30) + u16(pos + 32);
  }
  requireOk(pos === end);
  const elements = (doc, t) => [...doc.getElementsByTagNameNS('*', t)];
  async function xml(name) {
    const i = entries.get(name);
    requireOk(i !== undefined);
    const off = u32(i + 42),
      mode = u16(i + 10),
      size = u32(i + 24);
    const start = off + 30 + u16(off + 26) + u16(off + 28);
    requireOk(size <= 3e6 && u32(off) === 0x04034b50 && [0, 8].includes(mode) && u16(off + 8) === mode);
    let bytes = raw.slice(start, start + u32(i + 20));
    if (mode === 8) {
      const r = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream('deflate-raw'))
        .getReader();
      bytes = new Uint8Array(size);
      let p = 0;
      for (;;) {
        const { done, value } = await r.read();
        if (done) break;
        if (p + value.length > size) {
          await r.cancel();
          throw Error('limit');
        }
        bytes.set(value, p);
        p += value.length;
      }
      requireOk(p === size);
    }
    let crc = -1;
    for (let k of bytes) {
      crc ^= k;
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    requireOk(bytes.length === size && ~crc >>> 0 === u32(i + 16));
    const src = text(bytes);
    requireOk(!/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(src));
    const doc = new DOMParser().parseFromString(src, 'application/xml');
    requireOk(!elements(doc, 'parsererror').length);
    return doc;
  }
  const sheets = elements(await xml('xl/workbook.xml'), 'sheet');
  requireOk(sheets.length === 16 && sheets[0].getAttribute('name') === '经营总控');
  const id = sheets[0].getAttributeNS(
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    'id',
  );
  const target = elements(await xml('xl/_rels/workbook.xml.rels'), 'Relationship')
    .find((e) => e.getAttribute('Id') === id)
    ?.getAttribute('Target');
  requireOk(['worksheets/sheet1.xml', '/xl/worksheets/sheet1.xml'].includes(target));
  const concat = (x) =>
    elements(x, 't')
      .map((t) => t.textContent)
      .join('');
  const ss = entries.has('xl/sharedStrings.xml')
    ? elements(await xml('xl/sharedStrings.xml'), 'si').map(concat)
    : [];
  const fields = {};
  for (const c of elements(await xml('xl/worksheets/sheet1.xml'), 'c')) {
    const a = c.getAttribute('r'),
      t = c.getAttribute('t');
    if (!/^(B3|C(3|5|8|9|1[0-5]|26|35)|D3|E3|F3|E5)$/.test(a)) continue;
    const v = elements(c, 'v')[0]?.textContent ?? '';
    const value = t === 's' ? ss[+v] : t === 'inlineStr' ? concat(c) : v;
    requireOk(t !== 'e' && value !== undefined && value.length <= 90 && !Object.hasOwn(fields, a));
    fields[a] = value;
  }
  const a = fields;
  for (const [k, v] of Object.entries({
    B3: '经营总控',
    C3: project20,
    D3: op20.code,
    E3: op20.revision,
    F3: 'V2.0.5',
    C35: data.snapshot,
  }))
    requireOk(a[k] === v);
  requireOk(
    ['甲', '乙', '丙'].includes(a.C5) && (!op20.reference || verified.some((v) => v.key === a.E5)),
  );
  requireOk(
    ['C8', 'C10', 'C11', 'C12', 'C13', 'C14', 'C15', 'C26'].every(
      (k) => a[k] && a[k].trim() && !a[k].startsWith('#'),
    ),
  );
  requireOk(
    /^[0-7]$/.test(a.C13) &&
      (a.C26 === '待补证' || (Number.isFinite(+a.C26) && +a.C26 >= 0 && +a.C26 <= 100.00001)),
  );
  requireOk(!a.C9 ? !['贡献达标', '暂缓下单'].includes(a.C8) : Number.isFinite(+a.C9));
  return a;
}
function exchange20() {
  const input = $('#xlsx20'),
    box = $('#out20');
  let ticket = 0;
  $('#forget20').onclick = () => {
    ticket++;
    box.replaceChildren();
    input.value = '';
  };
  input.onchange = async () => {
    const n = ++ticket,
      file = input.files[0];
    input.value = '';
    box.textContent = '正在校验本地文件';
    try {
      const a = await summary20(file);
      if (n !== ticket) return;
      box.innerHTML =
        navTitle('已导入 Excel 缓存 · 供应商' + a.C5 + ' / ' + (a.E5 || '待核')) +
        tab20(
          ['报价', '单笔贡献', '半速预算', '样品', '投放', '阶段', '复盘', '机会分', '动作'],
          [
            [
              a.C8,
              a.C9 ? fmt(+a.C9) : '待核',
              a.C10,
              a.C11,
              a.C12,
              a.C13 + '/7',
              a.C14,
              a.C26 === '待补证' ? a.C26 : (+a.C26).toFixed(1),
              a.C15,
            ].map(html),
          ],
        );
    } catch {
      if (n === ticket)
        box.textContent =
          '未导入。请使用本批项目、SKU 和修订版匹配的 V2.0.5 总控台，完整重算后保存为 xlsx，并用支持本地解压的浏览器打开。';
    }
  };
}
