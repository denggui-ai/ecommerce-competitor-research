// Generated round for ego-browser nodejs. One goal, one task space.
const fs = await import("node:fs/promises");
const root = cfg.root;
let meter;
const settings = {
  mode: cfg.mode,
  limit: cfg.limit,
  variants: cfg.variants,
  intervalMs: cfg.intervalMs,
  budget: cfg.budget,
};
async function update(file, value) {
  const path = root + "/" + file,
    tmp = path + "." + Date.now() + ".part";
  await fs.writeFile(tmp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  await fs.rename(tmp, path);
}
async function readIf(file) {
  try {
    if ((await fs.lstat(root + "/" + file)).isSymbolicLink())
      throw Error("Linked cache file");
    return JSON.parse(await fs.readFile(root + "/" + file, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function withLock() {
  const lock = root + "/.round.lock";
  await fs.mkdir(lock, { mode: 0o700 });
  try {
    const prior = (await readIf("checkpoint.json")) || {};
    if (JSON.stringify(prior) !== JSON.stringify(cfg.expected))
      throw Error("Stale round. Inspect checkpoint.");
    const last = await readIf("activity.json");
    const { setTimeout: delay } = await import("node:timers/promises");
    meter = createMeter(
      cfg,
      last?.timestamp,
      Date.now,
      delay,
      (info) =>
        update("activity.json", {
          ...info,
          id: cfg.id || cfg.op,
          stage,
          settings,
        }),
      async (kind) => {
        paused = true;
        await mark("budget_pause", kind);
      },
    );
    await collect();
  } finally {
    await fs.rmdir(lock);
  }
}
let task,
  page,
  paused = false,
  stage = cfg.resume || cfg.checkOnly ? cfg.previousStage : cfg.op;
const save = async (name, data) => {
  const path = root + "/" + name,
    tmp = path + "." + Date.now() + ".part";
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), {
    flag: "wx",
    mode: 0o600,
  });
  await fs.link(tmp, path);
  await fs.unlink(tmp);
};
async function mark(status, reason = "") {
  const stamp = {
    id: cfg.id || cfg.op,
    stage,
    settings,
    actions: meter?.count() || 0,
    status,
    page: page?.label || cfg.page,
    at: new Date().toISOString(),
    reason,
  };
  const tmp = root + "/checkpoint." + Date.now() + ".part";
  await fs.writeFile(tmp, JSON.stringify(stamp), { flag: "wx", mode: 0o600 });
  await fs.rename(tmp, root + "/checkpoint.json");
  await fs.appendFile(root + "/events.jsonl", JSON.stringify(stamp) + "\n", {
    mode: 0o600,
  });
}
async function perform() {
  if (cfg.op === "start") {
    task = await createTaskSpace(cfg.name);
    const initial = (await task.tabs()).find((t) => t.label === "p1");
    if (!initial) throw Error("No initial tab");
    console.log({ connection: "connected", site: "untested", space: cfg.name });
    return;
  }
  if (cfg.resume) {
    const entry = (await listTaskSpaces()).find((s) => s.name === cfg.name);
    if (!entry) throw Error("Original task space closed. Check saved work.");
    if (entry.ownership === "agentDelegatedToUser") {
      task = await takeOverTaskSpace(cfg.name);
      page = task.userPage();
    } else if (entry.ownership === "user")
      throw Error("Check task ownership before resuming");
    else task = await useTaskSpace(cfg.name);
  } else task = await useTaskSpace(cfg.name);
  if (cfg.op === "finish") return task.finish({ keep: [] });
  if (!page) {
    const tab = (await task.tabs()).find((t) => t.label === cfg.page);
    if (!tab || tab.openedBy === "unknown")
      throw Error("Check assigned page in this task");
    if (
      (cfg.checkOnly || cfg.loadedOnly) &&
      tab.url.startsWith("chrome-extension:")
    )
      throw Error("Check original page");
    page = tab.url.startsWith("chrome-extension:")
      ? await task.newPage()
      : task.page(cfg.page);
  }
  console.log("working page", page.label);
  if (cfg.resume || cfg.checkOnly || cfg.loadedOnly) {
    await page.snapshot();
    await guard();
    const u = new URL(await page.url());
    if (
      cfg.op === "product"
        ? !["detail.tmall.com", "item.taobao.com"].includes(u.hostname) ||
          u.searchParams.get("id") !== cfg.id
        : u.hostname !== "s.taobao.com" || u.searchParams.get("q") !== cfg.query
    ) {
      throw Error(
        "Returned page does not match checkpoint, inspect assigned page",
      );
    }
  }
  if (cfg.checkOnly) {
    const visible = await page.evaluate(() => ({
      title: !!document
        .querySelector("[class^=ItemTitle--]")
        ?.innerText?.trim(),
      price: !!document
        .querySelector("[class^=normalPrice--]")
        ?.innerText?.trim(),
      options: document.querySelectorAll("[class^=valueItemText--]").length,
      reviewEntry: document.body.innerText.includes("查看全部评价"),
    }));
    await guard();
    if (
      !visible.title ||
      !visible.price ||
      (cfg.expected.reason?.startsWith("access_error") &&
        (!visible.options || !visible.reviewEntry))
    )
      throw Error("Current item not readable");
    await mark("checked");
    console.log({ id: cfg.id, mode: "read-only", ...visible });
    return;
  }
  // Don't navigate away from an access message which appeared between rounds.
  if (!cfg.resume && !cfg.checkOnly) {
    const current = new URL(await page.url());
    if (/(^|\.)(taobao|tmall)\.com$/.test(current.hostname)) await guard();
  }
  await mark("running");
  if (cfg.op === "search") {
    await search();
    await mark("saved");
  } else await product();
}
async function collect() {
  try {
    await perform();
  } catch (e) {
    if (!paused && page && cfg.op !== "finish") {
      if (/control|closed|ownership/i.test(e.message)) {
        await mark("awaiting_user", "check_control");
      } else {
        try {
          await guard();
        } catch (err) {
          if (paused) throw err;
        }
        await mark(
          "failed",
          cfg.checkOnly ? "access_error" : "inspect_current_page",
        );
      }
    }
    throw e;
  }
}
await withLock();

async function before(kind) {
  await meter.allow(kind, async () => {
    if (kind !== "navigate") {
      await guard();
      const u = new URL(await page.url());
      if (
        cfg.id
          ? !["detail.tmall.com", "item.taobao.com"].includes(u.hostname) ||
            u.searchParams.get("id") !== cfg.id
          : u.hostname !== "s.taobao.com"
      )
        throw Error("Wrong page before action");
    }
  });
}
async function visit(url) {
  await before("navigate");
  try {
    await page.goto(url);
  } catch (e) {
    if (!/blocks CDP access to all extensions/.test(e.message)) throw e;
    page = await task.newPage();
    console.log("using blank tab", page.label);
    await before("navigate");
    await page.goto(url);
  }
}
async function manual(reason) {
  paused = true;
  try {
    await mark("awaiting_user", reason);
  } finally {
    await task.handOff();
  }
  if (reason === "access_error_notice")
    throw Error("访问异常，已交还原页。请等待站点恢复，不重复登录或刷新。");
  throw Error("MANUAL 已交还用户，请先确认页面是否提供可操作的登录或验证入口");
}
async function guard() {
  const reason = await page.evaluate(() => {
    // The site may still display a product title, a few options and a price.
    if (
      /系统检测到当前访问存在异常|商品详情页将在一段时间后自动恢复/.test(
        document.body.innerText,
      )
    )
      return "access_error_notice";
    if (
      /页面访问出现了问题|页面暂时无法访问|操作过于频繁|访问过于频繁|请求过于频繁|请稍后再试|访问被拒绝/.test(
        document.body.innerText,
      )
    )
      return "access_error";
    if (
      /验证码拦截/.test(document.title) ||
      /_+tmd_+\/(punish|unde)/.test(location.pathname) ||
      /请完成验证|请按住滑块|请先登录后查看|安全验证|验证码登录|验证码已发送|验证后继续|访问受限|扫码登录|滑块验证|亲，请登录后/.test(
        document.body.innerText,
      ) ||
      /^(login|passport|sec)\./.test(location.hostname)
    )
      return "verification";
    for (const el of document.querySelectorAll("iframe")) {
      const rect = el.getBoundingClientRect(),
        style = getComputedStyle(el);
      if (
        rect.width < 2 ||
        rect.height < 2 ||
        style.display === "none" ||
        style.visibility === "hidden" ||
        style.opacity === "0"
      )
        continue;
      if (
        el.checkVisibility &&
        !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      )
        continue;
      if (
        rect.right <= 0 ||
        rect.bottom <= 0 ||
        rect.left >= window.innerWidth ||
        rect.top >= window.innerHeight
      )
        continue;
      let url;
      try {
        url = new URL(el.src, location.href);
      } catch {
        continue;
      }
      if (
        /_+tmd_+\/punish|captcha|punish|nocaptcha|verify|securitycheck/i.test(
          url.pathname,
        ) ||
        /^(login|passport|sec|captcha)\./i.test(url.hostname) ||
        /验证|登录|captcha/i.test(el.title || "") ||
        el.closest(".J_MIDDLEWARE_FRAME_WIDGET")
      )
        return "verification_frame";
    }
    return "";
  });
  if (reason === "verification_frame") {
    // Inspect only the visible blocker. Never record its URL, challenge or page dump.
    const top = await page.snapshot().catch(() => "");
    const match = top.match(
      /iframe (@\d+)[^\n]*(?:punish|captcha|_+tmd_+\/unde)/i,
    );
    if (match) {
      const text = await page
        .snapshot({ scope: "subtree", root: match[1] })
        .catch(() => "");
      if (
        /系统检测到当前访问存在异常|商品详情页将在一段时间后自动恢复/.test(text)
      )
        await manual("access_error_notice");
      if (
        /页面访问出现了问题|页面暂时无法访问/.test(text) ||
        (/验证码拦截/.test(text) &&
          /点我反馈/.test(text) &&
          !/滑块|按住|拖动|请完成|请点击|扫码登录|role:(button|textbox)/.test(
            text,
          ))
      ) {
        paused = true;
        await mark("failed", "access_error");
        throw Error(
          "Access error in frame. Verify manually whether normal content is available. Do not request a code.",
        );
      }
    }
  }
  if (reason === "access_error") {
    paused = true;
    await mark("failed", "access_error");
    throw Error("Access error. Inspect current page. No automatic retry.");
  }
  if (reason) await manual(reason);
}

async function search() {
  const u = new URL(await page.url());
  if (
    !cfg.resume &&
    !(u.hostname === "s.taobao.com" && u.searchParams.get("q") === cfg.query)
  )
    await visit(
      "https://s.taobao.com/search?q=" + encodeURIComponent(cfg.query),
    );
  await page.snapshot();
  await guard();
  await page
    .waitForFunction(
      () => document.querySelectorAll("a[class*=doubleCardWrapper]").length > 0,
      undefined,
      { timeout: 9500 },
    )
    .catch(() => false);
  await guard();
  if (new URL(await page.url()).hostname !== "s.taobao.com")
    throw Error("Check search page");
  if (
    await page.evaluate(() =>
      [...document.querySelectorAll("a[class*=doubleCardWrapper]")].some(
        (e) => !(e.querySelector('img[class*="mainImg--"]')?.naturalWidth > 1),
      ),
    )
  ) {
    await before("search-scroll");
    await page.evaluate(() =>
      document
        .querySelector("a[class*=doubleCardWrapper]:last-of-type")
        ?.scrollIntoView({ block: "center" }),
    );
    await page
      .waitForFunction(
        () =>
          [...document.querySelectorAll("a[class*=doubleCardWrapper]")].every(
            (e) => e.querySelector('img[class*="mainImg--"]')?.naturalWidth > 1,
          ),
        undefined,
        { timeout: 4500 },
      )
      .catch(() => false);
  }
  await guard();
  const data = await page.evaluate(() => {
    const query = new URL(location.href).searchParams.get("q");
    const cards = [...document.querySelectorAll("a[class*=doubleCardWrapper]")];
    const rows = cards.map((a, i) => {
      const val = (k) =>
        (a.querySelector('[class^="' + k + '--"]')?.innerText || "")
          .replace(/\s+/g, " ")
          .trim();
      const item = new URL(a.href),
        id = item.searchParams.get("id"),
        img = a.querySelector('img[class*="mainImg--"]');
      const pic = img?.currentSrc || img?.src || "";
      const isAd = !!a.querySelector('[class*="mainP4pPic--"]');
      return {
        n: i + 1,
        id,
        nodeID: a.id.replace(/^item_id_/, ""),
        title: val("title"),
        price: val("priceInt") + val("priceFloat"),
        tag: val("priceDesc"),
        pay: val("realSales"),
        area: val("procity"),
        shop: val("shopNameText"),
        source: item.hostname,
        isAd,
        pic: /^https:\/\/[\w.-]+\.alicdn\.com\//i.test(pic)
          ? pic.split("?")[0]
          : "",
        width: img?.naturalWidth || 0,
        priceBlock: val("priceWrapper"),
      };
    });
    return { query, title: document.title, at: new Date().toISOString(), rows };
  });

  if (data.query !== cfg.query || !data.rows.length)
    throw Error("Empty results or query mismatch, inspect snapshot");
  data.rows.forEach((row) => {
    if (row.pay && row.priceBlock.includes(row.pay))
      row.area = row.priceBlock.split(row.pay).at(-1).trim() || row.area;
    row.url = canonical(row.id, row.source);
  });
  await save("cards.json", data);
  console.log({
    query: data.query,
    count: data.rows.length,
    unique: new Set(data.rows.map((x) => x.id)).size,
    idChecks: data.rows
      .filter((x) => x.id !== x.nodeID || !x.url)
      .map((r) => r.n),
    missingThumbs: data.rows.filter((x) => !x.pic).length,
  });
}

function canonical(id, host) {
  if (
    !/^\d{5,25}$/.test(id) ||
    ![
      "item.taobao.com",
      "detail.tmall.com",
      "click.simba.taobao.com",
      "mclick.simba.taobao.com",
    ].includes(host)
  )
    return "";
  return (
    "https://" +
    (host === "detail.tmall.com" ? host : "item.taobao.com") +
    "/item.htm?id=" +
    id
  );
}

async function product() {
  const dir = cfg.id,
    path = root + "/" + dir;
  await fs.mkdir(path, { recursive: true, mode: 0o700 });
  if ((await fs.lstat(path)).isSymbolicLink())
    throw Error("Linked item directory");
  if (!cfg.resume && !cfg.loadedOnly) {
    const u = new URL(await page.url());
    if (
      !["detail.tmall.com", "item.taobao.com"].includes(u.hostname) ||
      u.searchParams.get("id") !== cfg.id
    )
      await visit(cfg.url);
  }
  await page.snapshot();
  await guard();
  const fresh = await productInfo(cfg);
  if (cfg.assist) return assist(fresh);
  const old = await fs.readdir(path);
  const reserve = async (names) => {
    const files = old.filter((n) => names.test(n));
    if (!files.length) return;
    const backup = path + "/.attempt-" + Date.now();
    await fs.mkdir(backup, { mode: 0o700 });
    for (const f of files) await fs.rename(path + "/" + f, backup + "/" + f);
  };
  const recorded = async (name) =>
    JSON.parse(await fs.readFile(path + "/" + name + ".json", "utf8"));
  let obj, options, reviews;
  if (!cfg.done.includes("images")) {
    stage = "images";
    await mark("running");
    await page
      .waitForFunction(
        () =>
          document.querySelector("#imageTextInfo-content.desc-root img") &&
          document.querySelector("img[class^=thumbnailPic--]"),
        undefined,
        { timeout: 8500 },
      )
      .catch(() => false);
    await guard();
    const lazy = await page.evaluate(() =>
      [
        ...document.querySelectorAll("#imageTextInfo-content.desc-root img"),
      ].some((e) => !e.complete || e.naturalWidth <= 1),
    );
    if (lazy) {
      await before("detail-scroll");
      await page.evaluate(() =>
        [...document.querySelectorAll("#imageTextInfo-content.desc-root img")]
          .at(-1)
          ?.scrollIntoView({ block: "center", behavior: "instant" }),
      );
      await page
        .waitForFunction(
          () =>
            [
              ...document.querySelectorAll(
                "#imageTextInfo-content.desc-root img",
              ),
            ].every((e) => e.complete && e.naturalWidth > 1),
          undefined,
          { timeout: 7000 },
        )
        .catch(() => false);
      await guard();
    }
    obj = await productInfo(cfg);
    const savedImages = await readIf(dir + "/images-progress.json");
    if (!savedImages || cfg.retry === "images")
      await reserve(/^(?:meta\.json|images-progress\.json|[md]\d+)$/);
    else if (savedImages.id !== dir)
      throw Error("Image checkpoint ID mismatch");
    await assets(obj, cfg.retry === "images" ? null : savedImages);
    await save(dir + "/meta.json", obj);
    await mark("saved");
    await guard();
  } else {
    obj = await recorded("meta");
    if (
      obj.id !== fresh.id ||
      (obj.shop && fresh.shop && obj.shop !== fresh.shop)
    )
      throw Error("Item identity changed");
  }
  if (cfg.imagesFirst || cfg.retry === "images") {
    console.log("option count", obj.sku.length);
    return;
  }
  if (cfg.retry === "reviews" && !cfg.done.includes("sku"))
    throw Error("Inspect missing SKU first");
  if (!cfg.done.includes("sku")) {
    stage = "sku";
    await guard();
    await mark("running");
    if (
      obj.sku?.length &&
      JSON.stringify(obj.sku) !== JSON.stringify(fresh.sku)
    )
      throw Error("Cached SKU list changed. Inspect saved evidence.");
    options = await variants();
    await reserve(/^skus\.json$/);
    await save(dir + "/skus.json", options);
    await mark("saved");
  } else options = await recorded("skus");
  if (cfg.retry === "sku") return;
  if (!cfg.done.includes("reviews")) {
    stage = "reviews";
    await guard();
    await mark("running");
    const partial =
      cfg.retry === "reviews"
        ? null
        : await readIf(dir + "/reviews-progress.json");
    if (partial && partial.id !== dir)
      throw Error("Review checkpoint ID mismatch");
    reviews =
      partial?.rows?.length >= cfg.limit
        ? { ...partial, status: "sample limit" }
        : await pullReviews(cfg, cfg.limit, partial);
    await guard();
    await reserve(/^reviews\.json$/);
    await save(dir + "/reviews.json", reviews);
    await mark("saved");
  } else reviews = await recorded("reviews");
  stage = "product";
  await mark("saved");
  console.log({
    id: obj.id,
    reused: cfg.done,
    main: obj.main.length,
    detail: obj.detail.length,
    failed: [...obj.main, ...obj.detail]
      .filter((x) => !x.file)
      .map((x) => x.failure),
    sku: options.length,
    unverified: options.filter((x) => !x.verified).length,
    reviews: reviews.rows.length,
    status: reviews.status,
    more: reviews.rows.filter((x) => x.more).length,
  });
}
async function productInfo(item) {
  await page.snapshot({ scope: "full_page" });
  const obj = await page.evaluate(() => {
    const val = (s) => document.querySelector(s)?.innerText?.trim() || "",
      list = (s) =>
        Array.from(document.querySelectorAll(s), (n) =>
          n.innerText.trim(),
        ).filter(Boolean);
    const thumbs = [
      ...document.querySelectorAll(
        "[class^=picGallery--] img[class^=thumbnailPic--]",
      ),
    ];
    const im = (n) => ({
      src: (n.currentSrc || n.src).split("?")[0],
      w: n.naturalWidth,
      h: n.naturalHeight,
    });
    let ds = [
      ...document.querySelectorAll("#imageTextInfo-content.desc-root img"),
    ];
    return {
      id: new URL(location.href).searchParams.get("id"),
      title: val("[class^=ItemTitle--]") || document.title,
      domain: location.hostname,
      shop: val("[class^=shopName--]"),
      price: val("[class^=normalPrice--]"),
      sku: list("[class^=valueItemText--]"),
      params: val("[class^=paramsWrap--]"),
      count: val("[class^=Comments--] [class^=titleWrapper]"),
      tags: list("[class^=Comments--] [class^=imprItem--]"),
      thumbs: thumbs.map(im),
      video: !!document.querySelector(
        "[class^=picGallery--] video,[class^=picGallery--] [class^=videoPic--]",
      ),
      detail: ds.map(im),
      otherDetail: (
        document.querySelector(".desc-root")?.innerText || ""
      ).slice(0, 650),
      at: new Date().toISOString(),
      blocked:
        /请完成验证|请按住滑块|请先登录后查看|安全验证|验证码登录|验证码已发送|验证后继续|访问受限/.test(
          document.body.innerText,
        ),
    };
  });

  await guard();
  if (
    obj.blocked ||
    obj.id !== item.id ||
    !obj.title ||
    !["item.taobao.com", "detail.tmall.com"].includes(obj.domain)
  )
    throw Error("Check item domain, id or title");
  obj.url = canonical(item.id, obj.domain);
  console.log({
    id: obj.id,
    title: obj.title,
    thumbs: obj.thumbs.length,
    detail: obj.detail.length,
    variants: obj.sku.length,
  });
  return obj;
}

async function assets(obj, previous) {
  const { createHash } = await import("node:crypto");
  const dir = root + "/" + cfg.id + "/";
  const progress = {
    id: cfg.id,
    rows: previous?.rows || [],
    previews: previous?.previews || {},
  };
  const saveState = async () =>
    update(cfg.id + "/images-progress.json", progress);
  const identity = (x) => JSON.stringify([x.src, x.w, x.h]);
  const seen = new Map();
  const hash = (buf) => createHash("sha256").update(buf).digest("hex");
  for (const row of progress.rows) {
    if (
      !/^[md][1-9]\d*$/.test(row.file) ||
      !(await fs.lstat(dir + row.file)).isFile() ||
      hash(await fs.readFile(dir + row.file)) !== row.sha256
    )
      throw Error("Bad image checkpoint");
    seen.set(identity(row), row);
  }
  const lookup = async (base) =>
    page.evaluate((base) => {
      const n = [...document.querySelectorAll("img[class^=mainPic--]")].find(
        (im) =>
          im.src.split("/").at(-1).split(".")[0] === base &&
          im.complete &&
          im.naturalWidth > 1,
      );
      return n
        ? { src: n.src.split("?")[0], w: n.naturalWidth, h: n.naturalHeight }
        : null;
    }, base);
  obj.main = [];
  obj.omitted = [];
  for (const [j, it] of obj.thumbs.entries()) {
    if (
      !j &&
      obj.thumbs.length > 1 &&
      (it.src === obj.thumbs[1].src || (obj.video && !it.src))
    ) {
      obj.omitted.push(obj.video ? "video" : "duplicate thumbnail");
      continue;
    }
    const base = it.src.split("/").at(-1).split(".")[0];
    if (!base) {
      obj.main.push({ ...it, fromThumb: true });
      continue;
    }
    let pic = progress.previews[identity(it)] || (await lookup(base));
    if (!pic) {
      await before("gallery");
      await page.hover("css:img[class^=thumbnailPic--] >> nth=" + j);
      await page
        .waitForFunction(
          (key) =>
            [...document.querySelectorAll("img[class^=mainPic--]")].some(
              (im) =>
                im.src.includes(key) && im.complete && im.naturalWidth > 1,
            ),
          base,
          { timeout: 3500 },
        )
        .catch(() => false);
      await guard();
      pic = await lookup(base);
    }
    if (pic) {
      progress.previews[identity(it)] = pic;
      await saveState();
    }
    obj.main.push(pic ? { ...pic } : { ...it, fromThumb: true });
  }
  await guard();
  // Read only image bytes already loaded for the current product.
  const { frameTree } = await page.cdp("Page.getResourceTree");
  for (const [kind, images] of [
    ["m", obj.main],
    ["d", obj.detail],
  ]) {
    for (const [i, pic] of images.entries()) {
      if (
        !/^https:\/\/[\w.-]+\.alicdn\.com\//i.test(pic.src) ||
        pic.w <= 1 ||
        pic.h <= 1
      ) {
        pic.failure = "placeholder or outside image host";
        pic.src = "";
        continue;
      }
      const file = kind + (i + 1),
        path = dir + file,
        old = progress.rows.find((x) => x.file === file);
      if (old) {
        if (identity(old) !== identity(pic))
          throw Error("Saved image order changed");
        pic.file = file;
        pic.sha256 = old.sha256;
        pic.method = "checkpoint";
        continue;
      }
      const prior = seen.get(identity(pic));
      if (prior) {
        await fs.copyFile(dir + prior.file, path, fs.constants.COPYFILE_EXCL);
        pic.method = "duplicate";
      } else {
        const match = frameTree.resources.find(
          (r) =>
            r.type === "Image" &&
            r.url.split("?")[0] === pic.src &&
            r.mimeType.startsWith("image/"),
        );
        const data = match
          ? await page
              .cdp("Page.getResourceContent", {
                frameId: frameTree.frame.id,
                url: match.url,
              })
              .catch(() => null)
          : null;
        if (data?.base64Encoded && data.content.length > 200) {
          await fs.writeFile(path, Buffer.from(data.content, "base64"), {
            flag: "wx",
            mode: 0o600,
          });
          pic.method = "loaded";
        } else {
          // No repeated network fetch of a failed URL in the same round.
          if (seen.has(identity(pic))) {
            pic.failure = "source unavailable";
            continue;
          }
          await before("image");
          const tmp = path + "." + Date.now() + ".part";
          const rec = await page
            .fetch(pic.src, { saveAs: tmp, timeout: 11000 })
            .catch(() => null);
          if ([401, 403, 429].includes(rec?.status) || rec?.status >= 500) {
            paused = true;
            await mark("failed", "access_error");
            throw Error("Image request refused. Stop.");
          }
          if (!rec?.ok) {
            pic.failure = "HTTP " + (rec?.status || "unavailable");
            seen.set(identity(pic), null);
            continue;
          }
          await fs.link(tmp, path);
          await fs.unlink(tmp);
          pic.method = "visible-source";
        }
      }
      pic.file = file;
      pic.sha256 = hash(await fs.readFile(path));
      const row = {
        file,
        src: pic.src,
        w: pic.w,
        h: pic.h,
        sha256: pic.sha256,
      };
      progress.rows.push(row);
      seen.set(identity(pic), row);
      await saveState();
    }
  }
}
async function variants() {
  const r = await page.snapshot({ scope: "full_page" });
  const values = await page.evaluate(() =>
    [...document.querySelectorAll("[class^=valueItem--]")].map((n) => [
      n.querySelector("[class^=valueItemText--]")?.innerText,
      n.className,
    ]),
  );
  const id = await page.evaluate(() =>
    new URL(location.href).searchParams.get("id"),
  );
  if (id !== cfg.id) throw Error("mismatch");
  const store = [];
  if (cfg.assist) {
    const normalize = (s) => s?.trim().replace(/\s+/g, " ");
    cfg.pick = cfg.assist.labels.map((s) => {
      const found = values.flatMap(([v], i) =>
        normalize(v) === normalize(s) ? [i + 1] : [],
      );
      if (found.length !== 1)
        throw Error("Check assisted SKU labels and available combinations");
      return found[0];
    });
  }
  const choice = selectOptions(values, cfg.variants, cfg.pick);
  if (
    cfg.previous?.some((x) => x.verified && !choice.pick.includes(x.position))
  )
    throw Error("Review previous SKU checkpoint");
  cfg.pick = choice.pick;
  if (cfg.root && !cfg.assist)
    await update(cfg.id + "/selection.json", {
      id: cfg.id,
      at: new Date().toISOString(),
      settings,
      ...choice,
    });
  const order = choice.pick.map((n) => n - 1);
  if (order.some((i) => !values[i]))
    throw Error("Inspect available SKU positions");
  for (const i of order) {
    await guard();
    const saved = cfg.previous?.find((x) => x.position === i + 1 && x.verified);
    if (saved && saved.label !== values[i]?.[0])
      throw Error("SKU checkpoint labels changed");
    if (store.length >= cfg.variants) break;
    if (
      !values[i]?.[0] ||
      /^(?:↓+|✅.*✅$)/.test(values[i][0]) ||
      /disabled/i.test(values[i][1]) ||
      !r.includes(values[i][0].slice(0, 6))
    )
      continue;
    if (saved) {
      store.push(saved);
      continue;
    }
    const active = await page.evaluate(
      (i) =>
        document
          .querySelectorAll("[class^=valueItem--]")
          [i].className.includes("isSelected"),
      i,
    );
    if (!active) {
      const old = await page.evaluate(
        () => document.querySelector("[class^=normalPrice--]")?.innerText,
      );
      await before("select-variant");
      const same = await page.evaluate(
        ({ i, label, id }) =>
          new URL(location.href).searchParams.get("id") === id &&
          document.querySelectorAll("[class^=valueItemText--]")[i]
            ?.innerText === label,
        { i, label: values[i][0], id: cfg.id },
      );
      if (!same) throw Error("SKU list changed, inspect options");
      await guard();
      await page.click("css:[class^=valueItemText--] >> nth=" + i);
      await page
        .waitForFunction(
          (old) =>
            !!document.querySelector("[class^=normalPrice--]")?.innerText &&
            document.querySelector("[class^=normalPrice--]")?.innerText !== old,
          old,
          { timeout: 1350 },
        )
        .catch(() => {});
    }
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const start = performance.now();
          let last = "",
            changed = start;
          const step = () => {
            let s =
              document.querySelector("[class^=normalPrice--]")?.innerText ||
              document.querySelector("[class^=priceWrap--]")?.innerText ||
              "";
            if (s !== last) {
              last = s;
              changed = performance.now();
            }
            if (
              (s && performance.now() - changed > 720) ||
              performance.now() - start > 2600
            )
              resolve(true);
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
    const o = await page.evaluate((i) => {
      const n = document.querySelectorAll("[class^=valueItem--]")[i];
      return {
        label: n.querySelector("[class^=valueItemText--]")?.innerText,
        active: n.className.trim().replace(/\s+/g, " "),
        price: document.querySelector("[class^=normalPrice--]")?.innerText,
        info: document
          .querySelector("[class^=priceWrap--]")
          ?.innerText?.slice(0, 60),
        check: /请完成验证|安全验证|请先登录|扫码登录|验证后继续/.test(
          document.body.innerText,
        ),
      };
    }, i);
    await guard();
    if (o.check) {
      await manual("verification");
    }
    if (
      (await page.evaluate(() =>
        new URL(location.href).searchParams.get("id"),
      )) !== cfg.id
    )
      throw Error("SKU product changed");
    const selected = await page.evaluate(() =>
      [...document.querySelectorAll("[class^=valueItem--][class*=isSelected]")]
        .map((e) =>
          e.querySelector("[class^=valueItemText--]")?.innerText?.trim(),
        )
        .filter(Boolean),
    );
    store.push({
      id: cfg.id,
      position: i + 1,
      at: new Date().toISOString(),
      label: o.label,
      selected,
      price: o.price || "",
      verified: !!(
        o.price &&
        o.label === values[i][0] &&
        o.active.includes("isSelected") &&
        selected.includes(o.label)
      ),
    });
    if (cfg.assist) await cfg.assistSave(store.at(-1));
    else if (cfg.root) {
      const part = root + "/" + cfg.id + "/sku-progress.json";
      const temp = part + "." + Date.now() + ".part";
      await fs.writeFile(
        temp,
        JSON.stringify({ id: cfg.id, pick: cfg.pick, rows: store }),
        { flag: "wx", mode: 0o600 },
      );
      await fs.rename(temp, part);
    }
  }

  if (cfg.pick)
    for (const n of cfg.pick) {
      if (!store.some((x) => x.position === n))
        store.push({
          id: cfg.id,
          position: n,
          label: values[n - 1]?.[0] || "",
          selected: [],
          price: "",
          verified: false,
        });
    }
  if (cfg.pick)
    store.sort(
      (a, b) => cfg.pick.indexOf(a.position) - cfg.pick.indexOf(b.position),
    );
  return store;
}
async function pullReviews(prod, limit = cfg.limit, partial = null) {
  const ls = (await page.snapshot({ scope: "full_page" })).split("\n");
  const j = ls.findIndex((t) => t.includes("查看全部评价"));
  const visible = await page.evaluate(
    (id) =>
      new URL(location.href).searchParams.get("id") === id &&
      document.body.innerText.includes("查看全部评价"),
    prod.id,
  );
  if (j < 0 || !visible)
    return { id: prod.id, rows: [], status: "missing review entry" };
  // Bind the action to its visible text, not an adjacent ref that could change.
  await guard();
  if (
    !(await page.evaluate(
      () => !!document.querySelector("[class^=Drawer--] [class^=comments--]"),
    ))
  ) {
    await before("open-reviews");
    await page.click('text="查看全部评价"');
  }
  const box = "[class^=Drawer--] [class^=comments--]";
  await page
    .waitForFunction(
      (s) =>
        document.querySelector(s)?.querySelectorAll("[class^=Comment--]")
          .length > 0,
      box,
      { timeout: 6000 },
    )
    .catch(() => {});
  const out = {
    id: prod.id,
    at: new Date().toISOString(),
    order: "",
    tags: [],
    rows: [],
    status: "",
    pages: [],
  };
  for (let round = 0; round < Math.ceil(limit / 10) + 2; round++) {
    await guard();
    const got = await page.evaluate(
      ({ box, id }) => {
        const panel = document.querySelector(
            "[class^=Drawer--] [class^=Comments--]",
          ),
          root = document.querySelector(box);
        if (
          new URL(location.href).searchParams.get("id") !== id ||
          /请完成验证|请按住滑块|请先登录后查看|安全验证|验证码登录|请先登录|验证后继续|扫码登录|访问受限/.test(
            document.body.innerText,
          )
        )
          return { blocked: true };
        if (!root || !panel) return { missing: true };
        const clean = (t) =>
          (t || "")
            .replace(/[\x00-\x1f]/g, " ")
            .replace(/1[3-9]\d{9}/g, "[隐藏号码]")
            .replace(/[\w.\-]+@[\w\-]+\.[a-z]{2,}/gi, "[隐藏邮箱]")
            .replace(/https?:\/\/\S+/g, "[已移除链接]")
            .replace(/\s+/g, " ")
            .trim();
        const rows = Array.from(
          root.querySelectorAll("[class^=Comment--]"),
          (e) => {
            const meta = clean(e.querySelector("[class^=meta--]")?.innerText);
            const text = [
              ...e.querySelectorAll(
                "[class^=contentWrapper--] [class^=content--]",
              ),
            ]
              .filter((n) => !n.closest("[class*=reply],[class*=Reply]"))
              .map((t) => clean(t.innerText))
              .filter(Boolean);
            return {
              date: meta.match(/\d{4}年\d{1,2}月\d{1,2}日/)?.[0] || "",
              sku: meta.split(/已购[：:]/).at(1) || "",
              body: text[0] || "",
              more: text.slice(1).join(" / "),
            };
          },
        );
        return {
          rows,
          sort: panel.querySelector("[class^=filterWrap--]")?.innerText,
          labels: panel.querySelector("[class^=condition--]")?.innerText,
          fold: panel.querySelector("[class^=foldInfoContent--]")?.innerText,
          done: root.innerText
            .match(
              /没有更多评价了|没有更多了|到底了|仅展示.{0,20}评价|暂无更多评价|全部加载完成|已显示全部评价/g,
            )
            ?.slice(-1),
          height: root.scrollHeight,
          top: root.scrollTop,
        };
      },
      { box, id: prod.id },
    );
    if (got.blocked) {
      await guard();
      if (await page.evaluate(() => /请先登录/.test(document.body.innerText)))
        await manual("verification");
      throw Error("Check review panel before resuming");
    }
    if (!got.rows?.length) {
      out.status = "missing";
      break;
    }
    if (!round) {
      out.order = got.sort;
      out.tags = got.labels;
      out.fold = got.fold;
    }
    out.pages.push(got.rows.length);
    if (partial?.rows?.length) {
      if (
        (partial.order || "") !== (out.order || "") ||
        partial.rows
          .slice(0, got.rows.length)
          .some((r, i) => JSON.stringify(r) !== JSON.stringify(got.rows[i]))
      )
        throw Error("Cached reviews changed. Keep batches separate.");
      // Keep the largest verified prefix until the drawer catches up.
      out.priorAt = partial.priorAt || partial.at;
    }
    if (
      got.rows.length < out.rows.length ||
      (out.rows.length > 0 &&
        out.rows.some(
          (r, i) => JSON.stringify(r) !== JSON.stringify(got.rows[i]),
        ))
    ) {
      out.status = "list changed";
      break;
    }
    out.rows = got.rows.slice(0, limit);
    if (cfg.assist) {
      out.status = "first visible batch";
      break;
    }
    if (cfg.root && out.rows.length >= (partial?.rows?.length || 0))
      await update(cfg.id + "/reviews-progress.json", {
        ...out,
        status: "in progress",
      });
    if (got.rows.length >= limit) {
      out.status = "sample limit";
      break;
    }
    if (got.done?.length) {
      out.status = got.done[0];
      break;
    }
    await before("more-reviews");
    await page.evaluate((s) => {
      const e = document.querySelector(s);
      e.scrollTo({ top: e.scrollHeight, behavior: "smooth" });
    }, box);
    const more = await page
      .waitForFunction(
        ({ box, n }) =>
          document.querySelector(box)?.querySelectorAll("[class^=Comment--]")
            .length > n ||
          /请完成验证|请先登录|扫码登录|滑块验证|安全验证/.test(
            document.body.innerText,
          ),
        { box, n: got.rows.length },
        { timeout: 4800 },
      )
      .catch(() => false);
    if (!more) {
      await guard();
      out.status = "no additional visible rows";
      break;
    }
  }

  if (out.rows.length < (partial?.rows?.length || 0))
    throw Error(
      "Review drawer did not reach the saved prefix. Inspect before continuing.",
    );
  out.status = out.status || "bounded scroll";
  return out;
}

// Only inspect missing fields. Match original image URLs against loaded content.
async function assist(fresh) {
  const a = cfg.assist,
    dir = cfg.id + "/",
    norm = (s) => s.trim().replace(/\s+/g, " ");
  if (norm(fresh.title) !== norm(a.title) || norm(fresh.shop) !== norm(a.shop))
    throw Error("Assisted shop or title changed");
  const previous = await readIf(dir + "assist.json");
  if (
    (previous?.at ?? null) !== a.prior ||
    (previous && previous.sourceHash !== a.sourceHash)
  )
    throw Error("Stale assistance. Recompute fields.");
  const doc = previous || {
    id: cfg.id,
    sourceHash: a.sourceHash,
    title: fresh.title,
    shop: fresh.shop,
    images: [],
    inspected: [],
    sku: [],
  };
  const flush = async () => {
    doc.at = new Date().toISOString();
    await update(dir + "assist.json", doc);
  };
  stage = "assist";
  await mark("running");
  if (a.params && fresh.params) {
    doc.params = fresh.params;
    doc.paramsAt = fresh.at;
    await flush();
  }
  if (a.images.length) {
    const { createHash } = await import("node:crypto");
    const { frameTree } = await page.cdp("Page.getResourceTree");
    for (const target of a.images) {
      await guard();
      const visible = (target.kind === "M" ? fresh.thumbs : fresh.detail).find(
        (x) => x.src === target.url && x.w > 1 && x.h > 1,
      );
      const hit =
        visible &&
        frameTree.resources.find(
          (x) =>
            x.type === "Image" &&
            x.url === target.url &&
            x.mimeType.startsWith("image/"),
        );
      if (hit) {
        const data = await page
          .cdp("Page.getResourceContent", {
            frameId: frameTree.frame.id,
            url: hit.url,
          })
          .catch(() => null);
        if (
          data?.base64Encoded &&
          data.content.length > 200 &&
          data.content.length < 44000000
        ) {
          const file = "assist-" + target.kind + target.n,
            bytes = Buffer.from(data.content, "base64");
          await fs.writeFile(root + "/" + dir + file, bytes, {
            flag: "wx",
            mode: 0o600,
          });
          doc.images.push({
            kind: target.kind,
            n: target.n,
            file,
            src: target.url,
            at: new Date().toISOString(),
            sha256: createHash("sha256").update(bytes).digest("hex"),
          });
        }
      }
      if (!doc.inspected.includes(target.key)) doc.inspected.push(target.key);
      await flush();
    }
  }
  if (a.labels.length) {
    cfg.assistSave = async (s) => {
      if (
        !s.verified ||
        s.selected.length !== 1 ||
        !a.labels.some((x) => norm(x) === norm(s.label))
      )
        return;
      const old = doc.sku.findIndex((v) => norm(v.label) === norm(s.label));
      if (old >= 0) doc.sku.splice(old, 1);
      doc.sku.push(s);
      await flush();
    };
    await variants();
  }
  if (a.reviews) {
    const r = await pullReviews(cfg, Math.min(40, cfg.limit));
    await guard();
    if (r.rows?.length) {
      doc.reviews = r;
      await flush();
    }
  }
  await guard();
  await mark("saved");
  console.log({
    id: cfg.id,
    assistedPrices: doc.sku.length,
    assistedImages: doc.images.length,
    assistedReviews: doc.reviews?.rows?.length || 0,
  });
}
