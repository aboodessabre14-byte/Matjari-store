// ===== Matjari متجري — Frontend =====
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

// ---------- Language & currency ----------
const LOCALE = { ar: 'ar-MA', fr: 'fr-FR', en: 'en-US' };
let lang = LS.get('mj_lang', null) || (navigator.language || 'ar').slice(0, 2);
if (!I[lang]) lang = 'ar';
const t = k => (I[lang][k] ?? I.en[k] ?? k);
const lbl = g => I[lang]['g_' + g] ?? g;
const nameOf = i => (i.key ? t(i.key) : lbl(i.name));

const CURRENCIES = ['MAD','USD','EUR','GBP','SAR','AED','QAR','KWD','EGP','DZD','TND','CAD','AUD','CHF','TRY','JPY','CNY','INR'];
// أسعار تقريبية تُستعمل عند انقطاع الإنترنت (الأساس: 1 MAD) — تُحدَّث تلقائياً من الإنترنت
let rates = { MAD:1, USD:0.108, EUR:0.092, GBP:0.080, SAR:0.405, AED:0.397, QAR:0.393, KWD:0.033, EGP:5.2, DZD:14.5,
  TND:0.34, CAD:0.150, AUD:0.165, CHF:0.087, TRY:4.6, JPY:16.5, CNY:0.78, INR:9.0 };
let cur = LS.get('mj_cur', 'MAD'); if (!CURRENCIES.includes(cur)) cur = 'MAD';
try { const c = JSON.parse(LS.get('mj_rates', 'null')); if (c && c.rates) rates = { ...rates, ...c.rates }; } catch {}

async function refreshRates() {
  try {
    const c = JSON.parse(LS.get('mj_rates', 'null'));
    if (c && Date.now() - c.ts < 12 * 3600e3) return;
    const r = await fetch('https://open.er-api.com/v6/latest/MAD');
    const d = await r.json();
    if (d && d.rates) {
      rates = { ...rates, ...d.rates };
      LS.set('mj_rates', JSON.stringify({ ts: Date.now(), rates: d.rates }));
      if (state.view === 'group') render();
    }
  } catch {}
}
function money(mad) {
  const v = Number(mad) * (rates[cur] || 1);
  try { return new Intl.NumberFormat(LOCALE[lang], { style: 'currency', currency: cur }).format(v); }
  catch { return v.toFixed(2) + ' ' + cur; }
}
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = 'Matjari متجري';
}

// ---------- State & API ----------
let token = LS.get('mj_tok', null), me = null, items = [], poll = null;
const state = { view: 'home', section: null, group: null, tab: 'inv', thread: null };

async function api(url, method = 'GET', body) {
  const r = await fetch('/api' + url, { method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const er = new Error(d.error || 'server'); er.data = d; throw er; }
  return d;
}
const errMsg = e => {
  const k = 'e_' + e.message; let m = t(k) !== k ? t(k) : e.message;
  if (e.message === 'coupon_min' && e.data) m += money(e.data.min);
  return m;
};
function showErr(m) { const e = $('#er'); if (e) e.textContent = m; }
function toast(m) { const e = document.createElement('div'); e.className = 'toast'; e.textContent = m;
  document.body.appendChild(e); setTimeout(() => e.remove(), 2800); }
function go(view, extra = {}) { clearInterval(poll); Object.assign(state, { view }, extra); render(); }
function logout() { LS.set('mj_tok', ''); token = null; me = null; coupon = null; go('auth'); }

// ---------- Header ----------
function drawHeader() {
  let dn = null; try { dn = new Intl.DisplayNames([lang], { type: 'currency' }); } catch {}
  $('#hdr').innerHTML = `
    <div class="logo" id="lg">Matjari <span>متجري</span></div>
    <div class="ctl">
      <select id="lang" aria-label="${esc(t('language'))}">
        <option value="ar" ${lang === 'ar' ? 'selected' : ''}>العربية</option>
        <option value="fr" ${lang === 'fr' ? 'selected' : ''}>Français</option>
        <option value="en" ${lang === 'en' ? 'selected' : ''}>English</option></select>
      <select id="cur" aria-label="${esc(t('currency'))}">${CURRENCIES.map(c =>
        `<option value="${c}" ${c === cur ? 'selected' : ''}>${c}${dn ? ' — ' + esc(dn.of(c)) : ''}</option>`).join('')}</select>
    </div>
    <nav>${me ? `<span class="mut">${esc(me.name)} ${me.role === 'owner' ? '👑' : ''}</span>
      ${me.role === 'owner' ? `<button class="ghost" id="nOwner">${t('ownerPanel')}</button>`
        : `<button class="ghost" id="nChat">${t('chatOwner')}</button>`}
      <button class="ghost" id="nOut">${t('logout')}</button>` : ''}</nav>`;
  $('#lg').onclick = () => me && go(me.role === 'owner' ? 'owner' : 'home');
  $('#lang').onchange = e => { lang = e.target.value; LS.set('mj_lang', lang); applyLang(); render(); };
  $('#cur').onchange = e => { cur = e.target.value; LS.set('mj_cur', cur); render(); };
  if ($('#nOwner')) $('#nOwner').onclick = () => go('owner');
  if ($('#nChat')) $('#nChat').onclick = () => go('chat');
  if ($('#nOut')) $('#nOut').onclick = logout;
}

async function render() {
  drawHeader();
  $('#notice').textContent = '📍 ' + t('deliveryNote');
  if (!me && state.view !== 'auth') return go('auth');
  ({ auth: viewAuth, home: viewHome, section: viewSection, group: viewGroup,
     chat: viewChat, owner: viewOwner })[state.view]();
}

// ---------- Password field with show/hide ----------
function pwField(id, ph, ac) {
  return `<div class="pw"><input id="${id}" type="password" placeholder="${esc(ph)}" autocomplete="${ac}">
    <button type="button" class="eye" data-eye="${id}" aria-label="${esc(t('show'))}" title="${esc(t('show'))}">👁</button></div>`;
}
function wireEyes() {
  document.querySelectorAll('[data-eye]').forEach(b => b.onclick = () => {
    const i = $('#' + b.dataset.eye), show = i.type === 'password';
    i.type = show ? 'text' : 'password';
    b.textContent = show ? '🙈' : '👁';
    b.setAttribute('aria-label', t(show ? 'hide' : 'show')); b.title = t(show ? 'hide' : 'show');
  });
}

// ---------- Auth ----------
const A = { mode: 'buyer', reg: false, f: { name: '', email: '', pw: '', code: '' } };
function viewAuth() {
  const draw = () => {
    $('#app').innerHTML = `<form class="form tile" id="af">
      <h2>${t(A.reg ? 'createAccount' : 'login')}</h2>
      <div class="tabs"><button type="button" class="${A.mode === 'buyer' ? 'on' : ''}" id="mb">${t('buyer')}</button>
        <button type="button" class="${A.mode === 'owner' ? 'on' : ''}" id="mo">${t('ownerApp')}</button></div>
      ${A.reg ? `<input id="name" placeholder="${esc(t('name'))}" autocomplete="name">` : ''}
      <input id="email" type="email" placeholder="${esc(t('email'))}" autocomplete="email">
      ${pwField('pw', t('password'), A.reg ? 'new-password' : 'current-password')}
      ${A.reg && A.mode === 'owner' ? pwField('code', t('ownerCode'), 'off') : ''}
      <button type="submit">${t(A.reg ? 'signup' : 'enter')}</button>
      <button type="button" class="ghost" id="sw">${t(A.reg ? 'haveAccount' : 'newAccount')}</button>
      ${A.mode === 'owner' ? `<p class="mut">${t('ownerHint')}</p>` : ''}
      <p class="err" id="er" role="alert"></p></form>`;
    ['name', 'email', 'pw', 'code'].forEach(k => { const e = $('#' + k); if (e) { e.value = A.f[k]; e.oninput = () => A.f[k] = e.value; } });
    wireEyes();
    $('#mb').onclick = () => { A.mode = 'buyer'; draw(); };
    $('#mo').onclick = () => { A.mode = 'owner'; draw(); };
    $('#sw').onclick = () => { A.reg = !A.reg; draw(); };
    $('#af').onsubmit = async ev => {
      ev.preventDefault(); showErr('');
      try {
        if (A.reg && A.mode === 'owner' && !A.f.code.trim()) return showErr(t('needCode'));
        const body = { email: A.f.email, password: A.f.pw };
        if (A.reg) { body.name = A.f.name; if (A.mode === 'owner') body.ownerCode = A.f.code; }
        const d = await api(A.reg ? '/register' : '/login', 'POST', body);
        if (A.mode === 'owner' && d.user.role !== 'owner') return showErr(t('notOwner'));
        token = d.token; me = d.user; LS.set('mj_tok', token);
        A.f.pw = ''; A.f.code = '';
        go(me.role === 'owner' ? 'owner' : 'home');
      } catch (e) { showErr(errMsg(e)); }
    };
  };
  draw();
}

// ---------- Shop ----------
async function loadItems() { items = await api('/items'); }
function viewHome() {
  $('#app').innerHTML = `<h1>${t('chooseSection')}</h1><div class="big">
    <div class="tile click" id="hp"><span class="emo">⚡</span>${t('pokemon')}</div>
    <div class="tile click" id="hf"><span class="emo">⚽</span>${t('football')}</div></div>`;
  $('#hp').onclick = () => go('section', { section: 'pokemon' });
  $('#hf').onclick = () => go('section', { section: 'football' });
}
async function viewSection() {
  await loadItems();
  const list = items.filter(i => i.section === state.section);
  const groups = [...new Set(list.map(i => i.group))];
  $('#app').innerHTML = `<button class="ghost" id="bk">${t('back')}</button>
    <h1 style="margin-top:12px">${t(state.section)}</h1>
    <div class="grid">${groups.map(g => {
      const stock = list.filter(i => i.group === g).reduce((s, i) => s + i.stock, 0);
      return `<div class="tile click ${g === 'Gold' ? 'gold' : ''}" data-g="${esc(g)}"><h3>${esc(lbl(g))}</h3>
        <div class="row"><span class="badge ${stock ? 'ok' : 'no'}">${t(stock ? 'available' : 'unavailable')}</span></div></div>`;
    }).join('')}</div>`;
  $('#bk').onclick = () => go('home');
  document.querySelectorAll('[data-g]').forEach(e => e.onclick = () => go('group', { group: e.dataset.g }));
}
let coupon = null;     // الكود المطبّق حالياً { code, type, value }
let confirmed = false; // تأكيد الزبون أنه في تيفلت وسيستلم يداً بيد
function couponLabel(c) {
  if (c.type === 'percent') return c.value + '%';
  if (c.type === 'fixed') return money(c.value);
  const it = c.freeItemId ? items.find(i => i.id === c.freeItemId) : null;
  return '🎁 ' + c.value + '× ' + (it ? nameOf(it) : t('freeSame'));
}
function priceHtml(i) {
  if (coupon && !i.gold && coupon.type === 'percent')
    return `<s>${esc(money(i.price))}</s> <b>${esc(money(i.price * (1 - coupon.value / 100)))}</b>`;
  return esc(money(i.price));
}
async function viewGroup() {
  await loadItems();
  const list = items.filter(i => i.section === state.section && i.group === state.group);
  const hasNormal = list.some(i => !i.gold);
  const couponBar = !hasNormal ? '' : coupon
    ? `<div class="tile" style="margin:12px 0"><b>🎟 ${esc(coupon.code)}</b> — ${t('couponApplied')}:
        ${esc(couponLabel(coupon))}
        <div class="mut">${coupon.minOrder ? t('couponMinNote') + esc(money(coupon.minOrder)) + ' · ' : ''}${t('couponGoldNote')}</div>
        <div class="row"><button class="ghost" id="cpr">${t('removeCode')}</button></div></div>`
    : `<div class="tile" style="margin:12px 0"><div class="row" style="margin-top:0">
        <input id="cpn" placeholder="${esc(t('discountCode'))}" style="flex:1;min-width:140px" autocomplete="off">
        <button id="cpa">${t('apply')}</button></div></div>`;
  $('#app').innerHTML = `<button class="ghost" id="bk">${t('back')}</button>
    <h1 style="margin-top:12px">${esc(lbl(state.group))}</h1>${couponBar}
    <label class="tile" style="margin:12px 0"><input type="checkbox" id="cfm" style="width:auto" ${confirmed ? 'checked' : ''}>
      <span>${t('confirmTiflet')}</span></label>
    <div class="grid">${list.map(i => `<div class="tile ${i.gold ? 'gold' : ''}">
      ${i.image ? `<img class="pic" src="${esc(i.image)}" alt="">` : ''}
      <h3>${esc(nameOf(i))}</h3><p class="mut">${t('price')}${priceHtml(i)}</p>
      <div class="row"><span class="badge ${i.stock ? 'ok' : 'no'}">${i.stock ? t('inStock') + i.stock : t('unavailable')}</span></div>
      <div class="row"><input class="sm" type="number" min="1" max="${i.stock}" value="1" id="q${i.id}" ${i.stock ? '' : 'disabled'}>
      <button data-b="${i.id}" ${i.stock ? '' : 'disabled'}>${t('buy')}</button></div></div>`).join('')}</div>`;
  $('#bk').onclick = () => go('section');
  $('#cfm').onchange = e => { confirmed = e.target.checked; };
  if ($('#cpa')) {
    const applyCode = async () => {
      try { coupon = await api('/coupon/check', 'POST', { code: $('#cpn').value }); viewGroup(); }
      catch (e) { toast(errMsg(e)); }
    };
    $('#cpa').onclick = applyCode; $('#cpn').onkeydown = e => e.key === 'Enter' && applyCode();
  }
  if ($('#cpr')) $('#cpr').onclick = () => { coupon = null; viewGroup(); };
  document.querySelectorAll('[data-b]').forEach(b => b.onclick = async () => {
    const it = items.find(x => x.id === Number(b.dataset.b));
    const useCode = coupon && it && !it.gold ? coupon.code : undefined;
    if (!confirmed) return toast(t('needConfirm'));
    try {
      await api('/buy', 'POST', { itemId: b.dataset.b, qty: $('#q' + b.dataset.b).value, couponCode: useCode, confirmed: true });
      if (useCode) coupon = null; // الكود يُستعمل مرة واحدة
      confirmed = false;          // يؤكد الزبون في كل طلب
      toast(t('bought'));
    } catch (e) { if (/^coupon_/.test(e.message)) coupon = null; toast(errMsg(e)); }
    viewGroup();
  });
}

// ---------- Chat ----------
const chatBox = () => `<div class="chat"><div class="msgs" id="msgs"></div>
  <div class="send"><input id="ct" placeholder="${esc(t('typeMsg'))}"><button id="cs">${t('send')}</button></div></div>`;
function wireChat(loadUrl, sendUrl, mine, extra) {
  const load = async () => {
    try {
      const ms = await api(loadUrl), box = $('#msgs'); if (!box) return;
      const atEnd = box.scrollTop + box.clientHeight >= box.scrollHeight - 40;
      box.innerHTML = ms.map(m => `<div class="m ${m.from === mine ? 'me' : 'them'}">${esc(m.text)}</div>`).join('');
      if (atEnd) box.scrollTop = box.scrollHeight;
      if (extra) extra();
    } catch {}
  };
  const send = async () => {
    const v = $('#ct').value.trim(); if (!v) return;
    $('#ct').value = '';
    try { await api(sendUrl, 'POST', { text: v }); } catch (e) { toast(errMsg(e)); }
    await load(); $('#msgs').scrollTop = 1e9;
  };
  $('#cs').onclick = send; $('#ct').onkeydown = e => e.key === 'Enter' && send();
  load(); clearInterval(poll); poll = setInterval(load, 3000);
}
function viewChat() {
  $('#app').innerHTML = `<button class="ghost" id="bk">${t('back')}</button>
    <h1 style="margin-top:12px">${t('chatOwner')}</h1>` + chatBox();
  $('#bk').onclick = () => go('home');
  wireChat('/chat', '/chat', 'buyer');
}

// ---------- Owner panel ----------
function viewOwner() {
  $('#app').innerHTML = `<h1>👑 ${t('ownerPanel')}</h1><div class="tabs">
    ${[['inv', 'inventory'], ['chat', 'chat'], ['ord', 'orders'], ['cpn', 'coupons']].map(([k, l]) =>
      `<button data-tab="${k}" class="${state.tab === k ? 'on' : ''}">${t(l)}</button>`).join('')}</div><div id="ob"></div>`;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { state.tab = b.dataset.tab; clearInterval(poll); viewOwner(); });
  clearInterval(poll);
  if (state.tab === 'inv') ownerInv(); else if (state.tab === 'chat') ownerChat();
  else if (state.tab === 'cpn') ownerCoupons(); else ownerOrders();
}
async function ownerCoupons() {
  await loadItems();
  const list = await api('/owner/coupons');
  const val = c => couponLabel(c) + (c.minOrder ? ' · ≥ ' + money(c.minOrder) : '');
  $('#ob').innerHTML = `<div class="tile" style="margin-bottom:14px"><h3>${t('coupons')}</h3>
    <p class="mut">${t('couponNote')}</p><p class="mut">${t('couponNote2')}</p><div class="row">
    <input id="cc" placeholder="${esc(t('discountCode'))} (WELCOME10)" style="width:200px" autocomplete="off">
    <select id="ct2" style="width:190px"><option value="percent">${t('percent')}</option><option value="fixed">${t('fixed')}</option><option value="free">${t('freeOpt')}</option></select>
    <input id="cv" type="number" step="0.01" placeholder="${esc(t('cvalue'))}" class="sm">
    <select id="cf" style="width:220px;display:none"><option value="0">${t('freeSame')}</option>${items.filter(i => !i.gold).map(i =>
      `<option value="${i.id}">${esc(nameOf(i))} — ${esc(lbl(i.group))}</option>`).join('')}</select>
    <input id="cmin" type="number" step="0.01" placeholder="${esc(t('minOrder'))}" style="width:170px">
    <input id="cm" type="number" placeholder="${esc(t('maxUses'))}" style="width:210px">
    <button id="ca">${t('add')}</button></div></div>
    <div class="tile" style="overflow:auto"><table><tr><th>${t('discountCode')}</th><th>${t('discount')}</th><th>${t('uses')}</th>
    <th>${t('status')}</th><th></th></tr>
    ${list.map(c => `<tr><td><b>${esc(c.code)}</b></td><td>${esc(val(c))}</td>
      <td>${c.uses}${c.maxUses ? ' / ' + c.maxUses : ''}</td>
      <td><span class="badge ${c.active ? 'ok' : 'no'}">${t(c.active ? 'active' : 'disabled')}</span></td>
      <td><button class="ghost" data-tg="${c.id}" data-on="${c.active ? 1 : 0}">${t(c.active ? 'disable' : 'enable')}</button>
      <button class="danger" data-dc="${c.id}">${t('del')}</button></td></tr>`).join('')
      || `<tr><td colspan="5" class="mut">—</td></tr>`}</table></div>`;
  const sync = () => { $('#cf').style.display = $('#ct2').value === 'free' ? '' : 'none'; };
  $('#ct2').onchange = sync; sync();
  $('#ca').onclick = async () => {
    try { await api('/owner/coupons', 'POST', { code: $('#cc').value, type: $('#ct2').value, value: $('#cv').value,
      maxUses: $('#cm').value, minOrder: $('#cmin').value, freeItemId: $('#cf').value }); ownerCoupons(); }
    catch (e) { toast(errMsg(e)); } };
  document.querySelectorAll('[data-tg]').forEach(b => b.onclick = async () => {
    await api('/owner/coupons/' + b.dataset.tg, 'PUT', { active: b.dataset.on !== '1' }); ownerCoupons(); });
  document.querySelectorAll('[data-dc]').forEach(b => b.onclick = async () => {
    if (confirm(t('confirmDel'))) { await api('/owner/coupons/' + b.dataset.dc, 'DELETE'); ownerCoupons(); } });
}
async function ownerInv() {
  await loadItems();
  $('#ob').innerHTML = `<div class="tile" style="margin-bottom:14px"><h3>${t('addProduct')}</h3>
    <p class="mut">${t('pricesNote')}</p><div class="row">
    <select id="ns" style="width:140px"><option value="pokemon">Pokémon</option><option value="football">Football</option></select>
    <input id="ng" placeholder="${esc(t('group'))}" style="width:150px"><input id="nn" placeholder="${esc(t('product'))}" style="width:150px">
    <input id="np" type="number" placeholder="${esc(t('priceMAD'))}" style="width:130px"><input id="nk" type="number" placeholder="${esc(t('stock'))}" class="sm">
    <input id="ni" placeholder="${esc(t('imageUrl'))}" style="width:200px">
    <label class="mut"><input type="checkbox" id="ngold" style="width:auto"> Gold</label>
    <button id="na">${t('add')}</button></div></div>
    <div class="tile" style="overflow:auto"><table><tr><th>${t('section')}</th><th>${t('group')}</th><th>${t('product')}</th>
    <th>${t('priceMAD')}</th><th>${t('stock')}</th><th></th></tr>
    ${items.map(i => `<tr><td>${i.section}</td><td>${esc(lbl(i.group))}</td><td>${esc(nameOf(i))}${i.gold ? ' 🏆' : ''}</td>
      <td><input class="sm" type="number" step="0.01" value="${i.price}" data-p="${i.id}"></td>
      <td><input class="sm" type="number" value="${i.stock}" data-s="${i.id}"></td>
      <td><button data-save="${i.id}">${t('save')}</button> <button class="danger" data-del="${i.id}">${t('del')}</button></td></tr>`).join('')}</table></div>`;
  $('#na').onclick = async () => {
    try { await api('/owner/items', 'POST', { section: $('#ns').value, group: $('#ng').value, name: $('#nn').value,
      price: $('#np').value, stock: $('#nk').value, image: $('#ni').value, gold: $('#ngold').checked }); ownerInv(); }
    catch (e) { toast(errMsg(e)); } };
  document.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
    const id = b.dataset.save;
    try { await api('/owner/items/' + id, 'PUT', { price: document.querySelector(`[data-p="${id}"]`).value,
      stock: document.querySelector(`[data-s="${id}"]`).value }); toast(t('saved')); } catch (e) { toast(errMsg(e)); } });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (confirm(t('confirmDel'))) { await api('/owner/items/' + b.dataset.del, 'DELETE'); ownerInv(); } });
}
function ownerChat() {
  $('#ob').innerHTML = `<div class="split"><div id="threads"></div><div id="cb"><p class="mut">${t('pickThread')}</p></div></div>`;
  const loadThreads = async () => {
    try {
      const th = await api('/owner/threads'), box = $('#threads'); if (!box) return;
      box.innerHTML = th.length ? th.map(x => `<div class="th ${state.thread === x.id ? 'on' : ''}" data-t="${x.id}">
        <b>${esc(x.name)}</b><div class="mut">${esc(x.last.slice(0, 40))}</div></div>`).join('') : `<p class="mut">${t('noBuyers')}</p>`;
      box.querySelectorAll('[data-t]').forEach(e => e.onclick = () => { state.thread = Number(e.dataset.t); open(); });
    } catch {}
  };
  const open = () => {
    $('#cb').innerHTML = chatBox();
    wireChat('/owner/chat/' + state.thread, '/owner/chat/' + state.thread, 'owner', loadThreads);
    loadThreads();
  };
  loadThreads();
  if (state.thread) open(); else poll = setInterval(loadThreads, 4000);
}
async function ownerOrders() {
  const o = await api('/owner/orders');
  $('#ob').innerHTML = `<div class="tile" style="overflow:auto"><table><tr><th>${t('date')}</th><th>${t('buyerCol')}</th>
    <th>${t('product')}</th><th>${t('qty')}</th><th>${t('discount')}</th><th>${t('total')}</th><th>${t('status')}</th><th></th></tr>
    ${o.map(x => `<tr><td>${new Date(x.ts).toLocaleString(LOCALE[lang])}</td><td>${esc(x.buyerName)}</td>
      <td>${esc(x.itemKey ? t(x.itemKey) : lbl(x.itemName))}</td><td>${x.qty}</td>
      <td>${x.freeQty ? '🎁 ' + x.freeQty + '× ' + esc(x.freeKey ? t(x.freeKey) : lbl(x.freeName)) + ' (' + esc(x.coupon) + ')'
        : x.discount > 0 ? esc('−' + money(x.discount)) + ' (' + esc(x.coupon) + ')' : '—'}</td><td>${esc(money(x.total))}</td>
      <td><span class="badge ${{ delivered: 'ok', cancelled: 'no' }[x.status] || 'wait'}">${t(x.status || 'pending')}</span></td>
      <td>${(x.status || 'pending') === 'pending' ? `<button data-od="${x.id}">${t('delivered')}</button>
        <button class="danger" data-oc="${x.id}">${t('cancelOrder')}</button>` : ''}</td></tr>`).join('')
      || `<tr><td colspan="8" class="mut">${t('noOrders')}</td></tr>`}</table></div>`;
  const setStatus = async (id, status) => {
    try { await api('/owner/orders/' + id, 'PUT', { status }); ownerOrders(); } catch (e) { toast(errMsg(e)); }
  };
  document.querySelectorAll('[data-od]').forEach(b => b.onclick = () => setStatus(b.dataset.od, 'delivered'));
  document.querySelectorAll('[data-oc]').forEach(b => b.onclick = () => { if (confirm(t('confirmCancel'))) setStatus(b.dataset.oc, 'cancelled'); });
}

// ---------- Start ----------
(async () => {
  applyLang();
  refreshRates();
  if (token) { try { me = await api('/me'); } catch { token = null; } }
  go(me ? (me.role === 'owner' ? 'owner' : 'home') : 'auth');
})();
