const $ = (s) => document.querySelector(s),
  rows = JSON.parse($("#sample").textContent),
  bands = [
    ...new Set(
      rows
        .slice()
        .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity))
        .map((x) => x.band)
        .filter(Boolean),
    ),
  ];
function make(t, text = "", cls = "") {
  const e = document.createElement(t);
  e.textContent = text;
  e.className = cls;
  return e;
}
function link(r, name) {
  const a = make("a", name);
  a.href = r.url;
  a.rel = "noreferrer noopener";
  a.target = "_blank";
  return a;
}
function money(n) {
  return n == null ? "—" : "¥" + n.toFixed(2);
}
const picks = rows
  .filter((r) => r.code)
  .sort((a, b) => a.code.localeCompare(b.code));
for (const r of picks) {
  const d = make("article");
  d.append(
    make(
      "small",
      r.code + (r.n ? "   /   第 " + r.n + " 位" : "   /   指定商品"),
    ),
  );
  if (r.thumb) {
    const img = make("img");
    img.src = r.thumb;
    img.alt = r.name;
    d.append(img);
  }
  d.append(
    make("h3", r.name),
    make("strong", r.n ? money(r.price) : r.display),
    make("div", r.pay, "pay"),
    make("p", r.reason),
    make("div", r.evidence, "state"),
  );
  if (r.thumb || r.hasData) {
    const a = make("a", "查看本地图文与评价");
    a.href = "打开调研.html#" + r.code;
    d.append(a);
  }
  d.append(link(r, "打开商品 ↗"));
  $("#picks").append(d);
}
function draw() {
  let q = $("#query").value.trim().toLowerCase();
  const filtered = rows.filter(
    (r) =>
      (!$("#via").checked || !r.via) &&
      (!$("#hot").checked || r.lower >= 10000) &&
      (!$("#sel").checked || r.code) &&
      [r.title, r.shop, r.kind, r.id, r.name]
        .join(" ")
        .toLowerCase()
        .includes(q),
  );
  const data = filtered.filter(
    (r) => !$("#band").value || r.band === $("#band").value,
  );
  let amounts = data
      .map((r) => r.price)
      .filter(Number.isFinite)
      .sort((a, b) => a - b),
    n = amounts.length;
  let mid = n
    ? (amounts[Math.floor((n - 1) / 2)] + amounts[Math.floor(n / 2)]) / 2
    : null;
  const stats = $("#stats");
  stats.replaceChildren();
  for (const [label, v] of [
    ["商品数", data.length],
    ["展示价中位数", money(mid)],
    ["付款标签 ≥ 1 万", data.filter((r) => r.lower >= 10000).length],
    ["推广跳转域", data.filter((r) => r.via).length],
  ]) {
    const s = make("div");
    s.append(make("small", label), make("strong", v));
    stats.append(s);
  }
  const bars = $("#bars");
  bars.replaceChildren();
  let ns = bands.map((k) => filtered.filter((r) => r.band === k).length);
  bands.forEach((k, i) => {
    let b = make("button", "", "bar");
    b.setAttribute("aria-pressed", String($("#band").value === k));
    let bg = make("span", "", "track"),
      fill = make("i");
    fill.style.width = (100 * ns[i]) / Math.max(1, ...ns) + "%";
    bg.append(fill);
    b.append(
      make("span", k + (k === "价格待核" ? "" : " 元")),
      bg,
      make("b", ns[i]),
    );
    b.onclick = () => {
      $("#band").value = $("#band").value === k ? "" : k;
      draw();
    };
    bars.append(b);
  });
  const tbl = $("#body");
  tbl.replaceChildren();
  const order = $("#order").value;
  data.sort((a, b) =>
    order === "p"
      ? (a.price ?? Infinity) - (b.price ?? Infinity)
      : order === "h"
        ? (b.lower ?? -1) - (a.lower ?? -1)
        : a.n - b.n,
  );
  for (let r of data) {
    let tr = make("tr", "", "item" + (r.code ? " picked" : "")),
      title = make("td"),
      amt = make("td");
    title.append(
      link(r, (r.code ? r.code + "   " : "") + r.title),
      make("div", r.shop + "  ·  " + r.id, "note"),
    );
    amt.append(
      make("b", money(r.price)),
      make(
        "div",
        r.price == null ? r.display || "待核" : r.tag || "未标价签",
        "note",
      ),
    );
    tr.append(
      make("td", r.n),
      title,
      amt,
      make("td", r.pay),
      make("td", r.via ? "推广域" : "商品域"),
      make("td", r.kind),
    );
    tbl.append(tr);
  }
  $("#empty").hidden = !!data.length;
}
for (const b of bands) {
  let o = make("option", b + (b === "价格待核" ? "" : " 元"));
  o.value = b;
  $("#band").append(o);
}
for (const e of document.querySelectorAll("input,select"))
  e.addEventListener("input", draw);
$("#clear").onclick = () => {
  for (const e of document.querySelectorAll("input")) {
    if (e.type === "checkbox") e.checked = false;
    else e.value = "";
  }
  for (const e of document.querySelectorAll("select")) e.selectedIndex = 0;
  draw();
};
draw();
