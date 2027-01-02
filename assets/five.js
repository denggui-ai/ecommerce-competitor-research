// Five readings of one archive. Reuse the research sheets, image objects and evidence dialogs.
;(() => {
  const root = $('#reading'), b = p.briefing;
  const panels = {overview:'负责人总览',ops:'电商运营',visual:'视觉设计',buy:'产品开发 / 采购',copy:'文案策划',evidence:'证据中心'};
  const shortNames = ['负责人','运营','视觉','开发采购','文案','证据'];
  const selectedPrices = prices.filter(x => x.basis === '选中价');
  const mains = images.filter(x => x.kind === '主图');
  const included = images.filter(x => x.kind === '详情' && brands[x.k].detail[x.key] !== '排除');
  const title = p.headline;
  const count = (n,t) => '<span><b>' + n + '</b>' + t + '</span>';
  const go = (href, text) => '<a href="#' + href + '">' + text + ' <span aria-hidden="true">↗</span></a>';
  const itemName = k => '<i>' + k + '</i>' + html(brands[k].name);
  const links = (...dest) => '<div class="jumpLine">' + dest.map(t=>go(...t)).join('') + '</div>';
  const hook = (id, content) => $('#'+id+' h2').insertAdjacentHTML('afterend',content);
  const noteOut = content => '<div class="outcome"><strong>交接与判断</strong><p>'+ref(content)+'</p>'+go('actions','看执行顺序')+'</div>';
  const stills = b.proofImages.length ? '<div class="stills">'+b.proofImages.map(([k,t])=>photo(k,t)).join('')+'</div>' : '';
  const decisionLinks = [['op2','核对标题与价格带'],['op4','读需求与反例'],['strategy','比较投入方案']];
  const brief = '<article id="overview"><div class="cover"><div class="leadText">' +
    '<div class="metaLine">负责人总览　/　'+html(p.channel)+'　·　'+html(p.period)+'</div>'+
    '<h1>'+ref(b.cover)+'</h1><p>'+ref(b.lead)+'</p></div><div class="coverPhoto">'+photo(p.hero,b.caption)+'</div>'+
    '<div class="denoms">'+count(cards.length,'搜索卡')+count(keys.length,'深读商品')+
      count(selectedPrices.length,'组选中价')+count(good.length+' / '+reviews.length,'纳入 / 原始评价')+
      count(mains.length+' / '+included.length,'主图 / 纳入详情')+'</div></div>'+
    '<div class="researchLine">'+go('start','综合研究全文')+go('op3','规格比价')+go('heat','评价热图')+
    go('wall','主图矩阵')+go('detail','长图并排')+go('gaps','机会与验证')+'</div>'+
    '<div class="judgment">'+b.decision.map(([label,head,body],i)=>
      '<div><small>0'+(i+1)+'　'+html(label)+'</small><h3>'+ref(head)+'</h3><p>'+ref(body)+'</p>'+
      go(...decisionLinks[i])+'</div>').join('')+'</div>'+noteOut(b.handoff);
  const buy = '<article id="buy" hidden><div class="overline">产品开发 / 采购　·　询样前</div>'+
    '<h1>'+ref(b.buyTitle)+'</h1><p class="leadNote">'+ref(b.buyLead)+'</p>'+
    links(['features','功能矩阵'],['op3','核对价格差'],['linkage','看同规格评价'],['buyCheck','跳到验样要求'])+
    '<section id="buyChoice"><h2>哪些规格放进询价单</h2>'+
    textTable('取舍|实物与竞品依据|给供应方的要求',b.choices)+'</section>'+
    '<section id="buyCheck"><h2>拿到样品后，怎样判断能否采用</h2>'+
    '<p class="fine">以下是建议的验样方法。自家实物、报价与复测结果均待核。</p>'+
    textTable('检查项|为什么要验|怎样验，留下什么|什么情况要改或停',b.accept)+
    links(['wall','看同位置主图'],['detail','并排查详情'],['voices','读买家原话'])+'</section>'+noteOut(b.buyOut)+'</article>';
  const copy = '<article id="copy" hidden><div class="overline">文案策划　·　发布前</div>'+
    '<h1>'+ref(b.copyTitle)+'</h1><p class="leadNote">'+ref(b.copyLead)+'</p>'+
    '<section class="draftLine"><div><small>首图候选　/　待核</small><h2>“'+ref(b.example)+'”</h2>'+
    '<small>选项名候选</small><h3>'+ref(b.variant)+'</h3><p>'+ref(b.exampleCheck)+'</p></div>'+
    '<div><h3>'+ref(b.proofTitle)+'</h3>'+stills+'</div></section>'+
    links(['voices','原话与版本'],['linkage','同名规格评价'],['op4','同条需求'],['wall','核主图'],['detail','逐屏查限定'])+
    '<section id="claims"><h2>怎样说，哪些词要收回</h2>'+
    textTable('读者的顾虑|买家原话与版本线索|有实证后可用的表达|发布条件与退一步的说法',b.copyRows)+
    '<p class="fine">商品图为竞品商家表述，评价为个人体验。不同版本、不同人的话不能合成同一份证明。</p></section>'+noteOut(b.copyOut)+'</article>';
  function sampleCard(k) {
    const b = brands[k], sku = skus[b.primary], key = k + '-M01';
    return '<div class="itemcard" data-item="' + k + '">' +
      (photos[key] ? photo(key) : '<div class="missing">首图未归档</div>') +
      '<h3>' + itemName(k) + '</h3>' +
      (sku ? '<div class="tagprice">' + ref('@' + sku.key) + fmt(sku.amount) +
         '<small>' + html(sku.basis) + '</small></div><small>' + html(sku.label) + '</small>' : '<p>代表规格价格待核</p>') +
      '<p>' + ref(b.segment) + '</p><button data-look="' + k + '">查本款图文 →</button>'+go('brand'+k,'打开单品档案')+'</div>';
  }
  const intro = '<div class="metaLine">' + html(p.channel) + '　·　' + html(p.period) + '</div>';
  const warning = data.checkpoint.protected ? '<strong class="pause">阶段研究 · 采集暂停</strong>' : '';
  const badge = '<svg viewBox="0 0 32 32" width="29" height="29" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#104c45"/><path d="M8 11h16M8 16h12M8 21h7" stroke="#fff" stroke-width="2.6"/><circle cx="23" cy="21" r="2.6" fill="#f9bf78"/></svg>';
  const choices = keys.map(k => '<option value="' + k + '">' + html(label(k)) + '</option>').join('');
  root.style.setProperty('--items', Math.max(1, keys.length));
  root.insertAdjacentHTML('afterbegin',
    '<header id="readerBar"><div><a href="#overview" class="readerTitle">' + badge + html(p.category) + '</a>' +
    '<nav aria-label="阅读视角">' + Object.entries(panels).map(([v,n],i) =>
       '<a aria-label="'+n+'" href="#' + v + '"><span>' + n + '</span><em>' + shortNames[i] + '</em></a>').join('') + '</nav>' + warning +
    '<a href="#start" class="readAll">研究全文 ↗</a>'+
    '<select aria-label="定位商品" id="subject"><option value="">全部商品</option>' + choices + '</select></div></header>' +
    brief+'<div class="readerHeading"><h2>'+keys.length+' 款竞品与对照版本</h2>' + go('visual','横向看图') +
    '</div><p class="fine">点首图可放大，点编号查选中规格。商家首图可能展示其他配置。'+ref(b.facts)+'</p>' +
    '<div class="itemgrid">' + keys.map(sampleCard).join('') + '</div>' +
    '<div class="handoffs">'+go('ops','运营选款与定价')+go('visual','视觉对照与实拍')+
    go('buy','开发采购与验样')+go('copy','文案与承诺范围')+'</div>'+
    '<aside class="boundary"><b>样本边界</b>　' + ref(p.limit) + '　'+go('source','查来源与进度')+'</aside></article>' +
    buy + copy +
    '<article id="evidence" hidden>' + intro + '<h1>查原始依据</h1><p>' + ref(p.limit) +
    '</p><div class="sources">' +
    [['market','搜索卡',cards.length,'价签、店铺和付款原文'],['sku','规格与报价',prices.length,selectedPrices.length + ' 组选中价，其余分口径看'],
     ['reviews','买家评价',reviews.length,good.length + ' 条纳入，保留追评和排除原因'],
     ['image','商品原图',images.length,mains.length + ' 主图 · ' + included.length + ' 张纳入详情']].map(
       ([k,n,v,t]) => '<button data-lib="' + k + '"><strong>' + n + ' ↗</strong><b>' + v + '</b>' + t + '</button>').join('') +
    '</div><h2>按商品追查</h2><div class="byItem">' + keys.map(k =>
      '<div data-item="' + k + '"><h3>' + itemName(k) + '</h3>' + button('sku','规格',k) + button('reviews','评价',k) +
      button('image','原图',k) + '<button data-look="' + k + '">看图文 →</button></div>').join('') +
    '</div><div class="readerHeading"><h2>综合研究全文</h2>' + go('start','打开完整正文') +
    '</div><p class="fine">保留原始章节与对照工具。需要打印时从综合正文打印。</p>' +
    '<div class="deepLinks">' + pages.map(x => go(x.id,html(x.nav))).join('') + '</div></article>');
  $('#op1 h2').insertAdjacentHTML('afterend', '<div class="take"><h3>' + ref(title) + '</h3><p>' + ref(p.hypothesis) + '</p></div>');
  $('#vi1 h2').insertAdjacentHTML('afterend','<p class="fine">' + mains.length +
    ' 张主图　/　' + included.length + ' 张纳入详情　·　点图放大</p>');
  // Stable heights even for mixed square and portrait originals. Never move a later image into a gap.
  for (const wall of $$('#visual .gallery')) {
    wall.style.setProperty('--items', wall.children.length);
    for (const fig of wall.children) {
      const k = fig.querySelector('b').textContent[0];
      fig.dataset.item = k;
    }
  }
  for (const row of $$('#op3 table:nth-of-type(1) tbody tr')) {
    const sku = row.querySelector('td:nth-child(2) button[data-ref]');
    if (sku && sku.parentElement.textContent === sku.dataset.ref && skus[sku.dataset.ref]) {
      row.dataset.item = sku.dataset.ref[0];
      sku.parentElement.insertAdjacentHTML('beforeend', '<button data-look="' + row.dataset.item + '">看图</button>');
    }
  }
  for (const sel of ['#op2 .scroll:last-of-type tr', '#op5 tbody tr', '#vi3 tbody tr', '#vi4 tbody tr']) {
    $$(sel).forEach(row => {const k=row.cells[0]?.textContent[0]; if (keys.includes(k)) row.dataset.item=k;});
  }
  // Paired amounts share a basis and scale only inside each comparison.
  const comparable = p.pairs.filter(([,a,b,type]) => type === '同档' && skus[a].k !== skus[b].k);
  if (comparable.length) {
    $('#op3 .parallel').insertAdjacentHTML('afterend', '<div class="comparePairs">' +
      comparable.map(([task,a,b,,note]) => {
        const max = Math.max(skus[a].amount,skus[b].amount,0.01);
        return '<div><h3>' + ref(task) + '</h3><small>' + html(skus[a].basis) + ' · 每组独立比较</small>' +
          [a,b].map(key => '<span>' + ref('@' + key) + '<b style="width:' +
            Math.max(0,100*skus[key].amount/max) + '%"></b>' + fmt(skus[key].amount) + '</span>').join('') +
          '<p>' + ref(note) + '</p></div>';
      }).join('') + '</div>');
  }
  // Keep the original research controls in one place, with an entrance at each decision.
  hook('op1',links(['op3','同配置谁更低'],['strategy','比较方案'],['position','定位地图']));
  hook('op2',links(['market','切换样本看中位数'],['position','竞争位置'],['bridge','查展示价与选中价']));
  $('#op3 .parallel').insertAdjacentHTML('afterend',
      links(['bridge','逐款核价格来源'],['prices','看差额与比例'],['features','功能矩阵'],['linkage','同规格评价'])+
      '<h3>逐项核对功能与版本</h3>');
  hook('op4','<div class="take">'+ref(b.opsTake)+'</div>'+
    links(['heat','评价热图'],['sensitivity','等窗口与去重'],['tags','主题定义'],['voices','买家原话'],['linkage','规格匹配']));
  hook('op5',links(...keys.map(k=>['brand'+k,html(label(k))])));
  hook('op6',links(['journey','购买旅程'],['gaps','差异化机会'],['wall','主图矩阵'],['detail','并排看详情']));
  hook('op7',links(['buy','对照验样要求'],['copy','核文案条件'],['vi8','看摄影清单'],['actions','看执行顺序']));
  hook('vi1',links(['wall','完整主图矩阵'],['wall','缩略对照'],['detail','详情并排']));
  $$('#vi1 .jumpLine a')[0].dataset.tile='all';
  $$('#vi1 .jumpLine a')[1].dataset.tile='small';
  hook('vi2',links(['wall','全图位与缩略切换']));
  for(const h of $$('#vi2 h3')) {
    const m=h.textContent.match(/M(\d+)/);
    if(m) h.insertAdjacentHTML('beforeend','<a href="#wall" data-tile="'+Number(m[1])+'">同位放大 ↗</a>');
  }
  hook('vi3',links(['wall','主图矩阵'],['position','看商品定位']));
  hook('vi4',links(['height','对照详情篇幅'],['detail','同步滚动长图']));
  for(const h of $$('#vi5 h3')) {
    const k=h.textContent[0], vs=selected.find(x=>x!==k);
    if(!dkeys.includes(k) || !vs) continue;
    h.insertAdjacentHTML('beforeend','<a href="#detail" data-columns="'+k+vs+'">与 '+vs+' 并排看 ↗</a>');
  }
  hook('vi6',links(['heat','评价热图'],['voices','原话与反例'],['wall','完整主图'],['detail','详情并排'])+
    '<h3>'+ref(b.proofTitle)+'</h3>'+stills);
  hook('vi7',links(['wall','对照主图'],['height','查看篇幅分配']));
  hook('vi8','<p>'+ref(b.visualNote)+'</p>'+links(['buyCheck','样品验收条件'],['wall','比构图'],['detail','核实步骤']));
  hook('vi9',links(['wall','主图矩阵'],['copy','候选图注与限定']));
  hook('vi10',links(['height','对照篇幅'],['detail','并排检查顺序'],['copy','复核图注']));
  // Some research sheets exist only with search cards, matching pairs or usable detail images.
  for (const link of $$('#reading a[href^="#"]')) {
    if (!document.getElementById(link.hash.slice(1))) link.remove();
  }
  const quotes = $$('#op4 .scroll').find(x => x.querySelector('th')?.textContent === '场景');
  if (quotes && p.voices.length > 5) {
    const taken = new Set();
    const picks = p.voices.filter(([,k]) => !taken.has(k[0]) && taken.add(k[0])).slice(0,3);
    const details = document.createElement('details');
    details.innerHTML = '<summary>全部 ' + p.voices.length + ' 段原话与购买规格</summary>';
    quotes.before(details);
    details.append(quotes);
    details.insertAdjacentHTML('beforebegin', '<div class="quickQuotes">' +
      picks.map(([t,k,v])=>'<blockquote><p>“' + html(v) + '”</p>' + ref('@'+k) + ' ' + ref(t) +
      '</blockquote>').join('') + '</div>');
  }
  for (const [key,items] of [['#op1',p.strategies],['#vi7',p.roles.directions],['#vi9',p.shoot]]) {
    if (!items.length) continue;
    const scroll = $$(key+' .scroll').at(-1);
    const heads = Array.from(scroll.querySelectorAll('th'),x=>html(x.textContent));
    scroll.outerHTML = '<div class="plans">' + items.map(([t,...rest])=>'<div><h3>'+ref(t)+'</h3>'+
      rest.map((s,i)=>'<small>'+heads[i+1]+'</small><p>'+ref(s)+'</p>').join('')+'</div>').join('')+'</div>';
  }
  // Preserve the original table structure for comparison; compact task lists for narrow screens.
  for (const table of $$('#buy table,#copy table,#op1 table,#op5 table,#op6 table,#op7 table,#vi6 table,#vi7 table,#vi8 table,#vi9 table,#vi10 table')) {
    const headings = Array.from(table.tHead.rows[0].cells, x => x.textContent);
    table.classList.add('tasks');
    for (const row of table.tBodies[0].rows)
      Array.from(row.cells).forEach((cell,i) => cell.dataset.label = headings[i]);
  }
  for (const table of $$('#reading table:not(.tasks):not(.parallel table)')) {
    table.style.minWidth = Math.max(480, table.rows[0].cells.length * (table.matches('.supply') ? 110 : 130)) + 'px';
  }
  loadPhotos(root);
  $('#top').insertAdjacentHTML('afterbegin','<button id="toReading">返回报告</button>');
  $('#lib .bar').insertAdjacentHTML('beforeend','<button id="peer" hidden>查看这款图文 →</button>');
  const focus = $('#subject'), peer = $('#peer');
  const offsets = new Map();
  const tabs = $$('#readerBar nav a');
  let current = '', returnView = 'overview', fromPhoto = 'ops', origin, lookup, photoLink;
  function select(k) {
    const here = current === 'ops' || current === 'visual' ? $('#'+current+' section') : null;
    const before = here?.getBoundingClientRect().top;
    focus.value = k;
    for (const el of $$('#reading [data-item]')) el.classList.toggle('picked', el.dataset.item === k);
    for (const node of $$('#reading .focusItem')) node.remove();
    if (!k) return;
    const b = brands[k];
    for (const v of ['ops','visual']) {
      const row = v === 'ops' ? b.proof : p.roles.products[k][1];
      const links = button('sku','核价',k) + button('reviews','评价',k) + button('image','原图',k);
      $('#' + v + ' .chapters').insertAdjacentHTML('afterbegin',
        '<div class="focusItem"><div><h3>' + itemName(k) + '</h3><p>' + ref(row) +
        '</p>' + links + (v === 'ops' ? '<button data-look="' + k + '">查看这款图文 →</button>' :
        '<button data-back-ops>← 返回'+(panels[fromPhoto]||'研究全文')+'</button>') + '</div><div class="focusStrip">' +
        allPhotos(k,'主图').map(img=>photo(img.key)).join('') + '</div></div>');
    }
    loadPhotos(root);
    if (here && window.scrollY > 0) window.scrollBy(0,here.getBoundingClientRect().top - before);
  }
  function show(id, restore = true) {
    const target = document.getElementById(id);
    const view = target?.closest('#reading article')?.id || (target?.closest('#report') ? 'deep' : 'overview');
    if (current && current !== view) offsets.set(current, window.scrollY);
    if (view === 'deep' && current !== 'deep' && id !== 'report') {
      returnView = current || 'overview';
      $('#toReading').textContent = '← 返回' + shortNames[Object.keys(panels).indexOf(returnView)];
    }
    current = view;
    document.body.dataset.view = view;
    document.body.classList.remove('open');
    for (const v of Object.keys(panels)) $('#'+v).hidden = v !== view;
    tabs.forEach(t => t.setAttribute('aria-current', t.hash === '#'+view ? 'page' : 'false'));
    if (target && target.matches('section')) {
      target.scrollIntoView({block:'start'});
    } else window.scrollTo(0, restore ? offsets.get(view) || 0 : 0);
    if (view === 'deep') spy();
    updateChapter();
  }
  function visit(id, restore) {
    if (location.hash !== '#' + id) history.pushState(null, '', '#' + id);
    show(id, restore);
  }
  function updateChapter() {
    if (!['ops','visual'].includes(current)) return;
    const sections = $$('#' + current + ' section');
    const nav = $('#' + current + ' nav');
    const edge = nav.scrollWidth > nav.clientWidth ? nav.getBoundingClientRect().bottom + 24 : 125;
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    const entry = atEnd ? sections.at(-1) : sections.filter(s => s.getBoundingClientRect().top <= edge).pop() || sections[0];
    for (const link of $$('#' + current + ' nav a')) {
      const active = link.hash === '#' + entry.id;
      link.setAttribute('aria-current', active ? 'location' : 'false');
      if (active && link.parentElement.scrollWidth>link.parentElement.clientWidth && (link.offsetLeft < link.parentElement.scrollLeft ||
        link.offsetLeft + link.offsetWidth > link.parentElement.scrollLeft + link.parentElement.clientWidth))
        link.parentElement.scrollLeft = Math.max(0,link.offsetLeft - 20);
    }
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => {
    const id=location.hash.slice(1);
    const panel=document.getElementById(id)?.closest('#reading article');
    show(current==='deep' && panel?.id===returnView ? returnView : id);
  });
  window.addEventListener('scroll', updateChapter, {passive:true});
  focus.addEventListener('change', () => {
    fromPhoto='ops';
    photoLink=null;
    select(focus.value);
    visit(current === 'visual' ? 'visual' : 'ops', false);
  });
  $('#brand').addEventListener('input', e => {
    peer.dataset.look = e.target.value;
    peer.hidden = !e.target.value;
  });
  $('#toReading').onclick = () => {
    visit(returnView);
    origin?.focus({preventScroll:true});
  };
  document.addEventListener('click', e => {
    const a = e.target.closest('button,a');
    if (!a) return;
    const x = a.dataset;
    if (a.matches('#reading a[href^="#"]') && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
      e.preventDefault();
      const dest=a.hash.slice(1);
      if (document.getElementById(dest)?.closest('#report')) origin=a;
      if (x.tile) change('tile',x.tile);
      if (x.columns) {
        selected=Array.from(x.columns);
        ribbons();
      }
      visit(dest, !!a.closest('#readerBar nav') && dest!==current);
    } else if (x.sample) {
      const wanted = new Set(x.sample.split(' ')), isMarket = x.sample.startsWith('#');
      openLib(isMarket ? 'market' : 'reviews', '', '',
        (isMarket ? cards : good).filter(t => wanted.has(isMarket ? '#' + t.n : t.key)), a.getAttribute('aria-label'));
    } else if (x.look) {
      if ($('#lib').open) $('#lib').close();
      fromPhoto=current;
      const source=a===peer ? lookup : a;
      photoLink=source && {node:source,y:source.getBoundingClientRect().top};
      select(x.look);
      visit('visual', false);
    } else if (a.hasAttribute('data-back-ops')) {
      visit(fromPhoto==='deep'?'report':fromPhoto);
      if (photoLink?.node.getClientRects().length) {
        window.scrollBy(0,photoLink.node.getBoundingClientRect().top-photoLink.y);
        photoLink.node.focus({preventScroll:true});
      }
    }
    if ($('#lib').open) {
      if (!a.closest('dialog')) lookup=a;
      const k = skus[x.ref]?.k || (x.ref && /^[A-Z]\d/.test(x.ref) ? x.ref[0] : x.brand || $('#brand').value);
      peer.hidden = !k;
      peer.dataset.look = k || '';
    }
  });
  show(location.hash.slice(1), false);
})();
