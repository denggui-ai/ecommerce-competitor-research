// Print a trusted, already validated V1.7 report. Uses only a temporary, offline context.
const { chromium } = require('playwright');
const sha = bytes => require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const fs = require('node:fs'),
  path = require('node:path'),
  { pathToFileURL } = require('node:url'),
  assert = require('node:assert/strict');
async function render(dir, check) {
  const folder = path.resolve(dir),
    src = path.join(folder, '深度竞品分析.html'),
    out = path.join(folder, '深度竞品分析.pdf');
  assert(!fs.existsSync(out), '使用没有旧 PDF 的新批次');
  assert(fs.lstatSync(src).isFile(), '需要本地 HTML');
  const manifest = path.join(folder, '核验.json');
  assert(fs.lstatSync(manifest).isFile(), '需要本地核验清单');
  const raw = fs.readFileSync(manifest);
  const stats = JSON.parse(raw);
  const htmlSHA = sha(fs.readFileSync(src));
  assert(!stats.print && stats.files[path.basename(src)] === htmlSHA, '打印前请核对清单与 HTML');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
      offline: true,
      serviceWorkers: 'block',
    });
    const errors = [],
      requests = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/^https?:/i, (r) => {
      requests.push(r.request().resourceType());
      return r.abort();
    });
    await page.goto(pathToFileURL(src).href);
    await page.waitForSelector('#report .sheet', { timeout: 12000 });
    const identity = await page.evaluate(() => {
      const data = JSON.parse(document.querySelector('#archive').textContent);
      return {category:data.plan.category,snapshot:data.snapshot};
    });
    assert.equal(identity.snapshot, stats.snapshot);
    if (check) await check(page);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      window.preprint();
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    await page.waitForFunction(
      () => [...document.querySelectorAll('#report img[src]')].every((i) => !i.getClientRects().length || (i.complete && i.naturalWidth > 0)),
      null,
      { timeout: 12000 },
    );
    await page.evaluate(async () => {
      for (let im of document.querySelectorAll('#report img[src]')) {
        // The interactive scroll sequences are hidden in print. Wait for actual print images.
        if (!im.getClientRects().length) continue;
        try {
          await im.decode();
        } catch {
          const local = new Image();
          local.src = im.src;
          await local.decode();
          if (local.naturalWidth !== im.naturalWidth || local.naturalHeight !== im.naturalHeight)
            throw new Error(im.alt + ' 打印尺寸不符');
        }
      }
    });
    let sections = await page.evaluate(() =>
      [...document.querySelectorAll('.sheet')].map((s) => ({
        id: s.id,
        zoom: +s.firstChild.style.zoom,
        height: Math.ceil(s.getBoundingClientRect().height),
        overflow: s.querySelector('.inside').scrollWidth > s.querySelector('.inside').clientWidth + 2,
      })),
    );
    assert(
      sections.every((s) => s.zoom >= 0.62 && s.height <= 724 && !s.overflow),
      JSON.stringify(sections.filter((s) => s.zoom < 0.62 || s.height > 724 || s.overflow)),
    );
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    assert.equal(sha(fs.readFileSync(src)), htmlSHA);
    assert.deepEqual(fs.readFileSync(manifest), raw);
    stats.print = {...identity, htmlSHA, pages:sections.length, pdfSHA:sha(pdf)};
    const tmp = path.join(folder, '.print-' + process.pid + '.json');
    fs.writeFileSync(tmp, JSON.stringify(stats, null, 2), {flag:'wx', mode:0o600});
    try {
      fs.writeFileSync(out, pdf, { flag: 'wx', mode: 0o600 });
      fs.renameSync(tmp, manifest);
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
    console.log(
      JSON.stringify({
        sectionCount: sections.length,
        minZoom: Math.min(...sections.map((s) => s.zoom)),
        errors,
        requests,
        pdf: pdf.length,
      }),
    );
  } finally {
    await browser.close();
  }
}
module.exports = render;
if (require.main === module)
  render(process.argv[2]).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
