// Pure decisions for the offline preview and the EGO collector. Positions start at 1.
function specKey(text) {
  const t = text.normalize("NFKC").trim().toLowerCase();
  // Remove a *known* colour only next to another dimension. A colour alone
  // is one comparison group. Unknown modifiers, bundle sizes and numbers stay.
  const colours =
    "(?:雪球白|钢琴黑|真空灰|米白黄|霁雾白|穹寂黑|冰釉粉|冰雾白|简约黑|胭脂粉|钢本色|本色|玫瑰金|深灰|浅灰|米白|奶白|藏青|墨绿|天蓝|[黑白灰粉红蓝绿黄紫橙银金棕])色?";
  const sep = String.raw`[\s\-_/·|]*`;
  const front = new RegExp(
    "^" +
      colours +
      sep +
      "(?=$|[0-9【(\\[（]|不锈钢|玻璃|纯钛|陶瓷|单件|套装|大号|中号|小号)",
  );
  const back = new RegExp(
    "(?:[\\s\\-_/·|]+|(?<=ml|克|件|装|】|\\)))" + colours + "$",
  );
  return t.replace(front, "").replace(back, "").replace(/\s+/g, "") || "仅颜色";
}
function selectOptions(values, max, explicit) {
  const groups = new Map();
  for (const [i, [label, classes]] of values.entries()) {
    if (
      !label?.trim() ||
      /^(?:↓+|✅.*✅$)/.test(label.trim()) ||
      /disabled/i.test(classes)
    )
      continue;
    const key = specKey(label);
    if (!groups.has(key))
      groups.set(key, { key, positions: [], choice: i + 1 });
    const row = groups.get(key);
    row.positions.push(i + 1);
    if (classes.includes("isSelected")) row.choice = i + 1;
  }
  const rows = [...groups.values()];
  const keyOf = (row) => row.key;
  const dimensions = [
    /(?:sus)?(?:201|304|316l?|430)(?!\d|ml)|纯钛|钛合金|陶瓷|玻璃|塑料|硅胶|木质|不锈钢/g,
    /\d+(?:\.\d+)?(?:ml|毫升|升|l\b|g|kg|克|cm|mm|厘米|毫米)|大号|小号|中号/g,
    /显温|温显|单节|双节|吸管|茶隔|滤网|直饮|保温|加热|双饮|旋盖|弹盖/g,
    /\d+\s*(?:件|个|只|支|包|套|双|片)|礼盒|套装|单件|配件|补充装/g,
  ];
  // Prefer new values on high priority axes. Unknown attributes are kept,
  // never assumed equivalent. Use source order to break a tie.
  const used = dimensions.map(() => new Set()),
    remaining = [...rows],
    ranked = [];
  const attrs = rows.map((row) =>
    dimensions.map((re) => (keyOf(row).match(re) || []).join("|")),
  );
  while (remaining.length && ranked.length < max) {
    let best = 0,
      score = -1;
    for (const [i, row] of remaining.entries()) {
      const features = attrs[rows.indexOf(row)];
      const s = features.reduce(
        (a, f, j) => a * 2 + Number(!!f && !used[j].has(f)),
        0,
      );
      if (s > score) {
        best = i;
        score = s;
      }
    }
    const row = remaining.splice(best, 1)[0];
    ranked.push(row.choice);
    attrs[rows.indexOf(row)].forEach((f, j) => {
      if (f) used[j].add(f);
    });
  }
  if (
    explicit &&
    (!Array.isArray(explicit) ||
      !explicit.length ||
      explicit.length > max ||
      new Set(explicit).size !== explicit.length ||
      explicit.some((n) => !rows.some((r) => r.positions.includes(n))))
  )
    throw Error("Inspect requested SKU positions");
  const pick = explicit || ranked.sort((a, b) => a - b);
  return {
    groups: rows,
    pick,
    labels: pick.map((n) => values[n - 1][0]),
    omitted: rows.filter((g) => !g.positions.some((n) => pick.includes(n)))
      .length,
  };
}
function createMeter(cfg, last, now, sleep, persist, stop) {
  let used = 0,
    previous = last || 0;
  return {
    count: () => used,
    async allow(kind, check) {
      if (used >= cfg.budget) {
        await stop(kind);
        throw Error("Round budget reached");
      }
      const wait = previous + cfg.intervalMs - now();
      if (wait > cfg.intervalMs)
        throw Error("Clock changed. Check saved timestamp.");
      if (wait > 0) await sleep(wait);
      await check();
      const timestamp = now();
      if (previous && timestamp - previous < cfg.intervalMs)
        throw Error("Minimum interval not met");
      previous = timestamp;
      used++;
      await persist({ timestamp, kind, used });
    },
  };
}
