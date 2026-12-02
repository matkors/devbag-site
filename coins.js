// DevBag coin leaderboard: search, clickable column sorting (click again to flip), who + period filters. State lives in the URL.
(() => {
  const API = 'https://fee-receipts-api.dialbridge-booking-api.workers.dev';
  const $ = s => document.querySelector(s);
  // first-party traffic counts (no cookies; see worker hit()). Skipped on the local preview.
  const hitlog = (k, x) => { try { if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return; const r = document.referrer ? new URL(document.referrer).host : null, q = new URLSearchParams(location.search); navigator.sendBeacon(API + '/api/hit', JSON.stringify({ k, p: location.pathname, r: r && r !== location.host ? r : null, s: q.get('utm_source') || q.get('ref') || null, x: x || null })); } catch {} };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = n => { n = Number(n || 0); if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B'; if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M'; if (n >= 1e4) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return '$' + Math.round(n).toLocaleString('en-US'); };
  const sol = n => { n = Number(n || 0); return n >= 100 ? Math.round(n).toLocaleString('en-US') : n >= 1 ? n.toFixed(1) : n > 0 ? n.toFixed(3) : '0'; };
  const ago = t => { if (!t) return ''; const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  const who = { dev: 'to the dev', holders: 'to holders', traders: 'to traders', shared: 'fee split', none: 'no creator fee' };
  const img = m => `<img src="https://images.pump.fun/coin-image/${esc(m)}?variant=86x86" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph'}))">`;
  const DEF_DIR = { fees: 'desc', new: 'desc', mcap: 'desc', peak: 'desc', name: 'asc' };

  const url = new URLSearchParams(location.search);
  const state = { sort: url.get('sort') || 'fees', dir: url.get('dir') || DEF_DIR[url.get('sort') || 'fees'], who: url.get('who') || '', period: url.get('period') || '', q: url.get('q') || '', offset: 0, max: 0 };
  let reqId = 0, busy = false;

  function sync() {
    document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === state[g.dataset.key]))));
    document.querySelectorAll('.sorth').forEach(b => { const on = b.dataset.sort === state.sort; b.classList.toggle('on', on); b.dataset.dir = on ? state.dir : ''; b.setAttribute('aria-sort', on ? (state.dir === 'asc' ? 'ascending' : 'descending') : 'none'); });
    const v = `${state.sort}:${state.dir}`, sel = $('#sortm');
    if (![...sel.options].some(o => o.value === v)) sel.add(new Option('Custom sort', v)); sel.value = v;
    $('#exq').value = state.q;
  }
  function pushUrl() {
    const p = new URLSearchParams();
    if (state.sort !== 'fees') p.set('sort', state.sort); if (state.dir !== DEF_DIR[state.sort]) p.set('dir', state.dir);
    for (const k of ['who', 'period', 'q']) if (state[k]) p.set(k, state[k]);
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : ''));
  }
  const medalOk = () => state.sort === 'fees' && state.dir === 'desc' && !state.q;
  function row(c, i) {
    const rank = i + 1, medal = medalOk() && rank <= 3 ? ` m${rank}` : '';
    const pct = state.max > 0 ? Math.max(1.5, Math.min(100, (c.fee_sol / state.max) * 100)) : 0;
    const earned = c.recipient === 'none' ? '<b class="z">none</b>' : `<b class="${c.fee_sol > 0 ? 'c-' + c.recipient : 'z'}">${sol(c.fee_sol)} <em>SOL</em></b>`;
    return `<a class="r2${medal}" href="./?ca=${esc(c.mint)}" style="--p:${pct.toFixed(1)}%">
      <span class="rk">${rank}</span>
      <span class="cc">${img(c.mint)}<span class="g"><span class="nm">${esc(c.name || '?')}</span><span class="sub">$${esc(c.symbol)}${c.created ? ` · ${ago(c.created)}` : ''}${c.graduated ? '<span class="grad"> · graduated</span>' : ''}</span></span></span>
      <span class="num">${usd(c.mcap_usd)}</span>
      <span class="num">${usd(c.ath_usd)}</span>
      <span class="num whob c-${c.recipient}">${who[c.recipient] || ''}</span>
      <span class="earn">${earned}<small>${c.fee_usd > 0 ? usd(c.fee_usd) : ''}<span class="m-only c-${c.recipient}">${c.fee_usd > 0 ? ' · ' : ''}${who[c.recipient] || ''}</span></small><span class="trk ${c.recipient === 'holders' ? 'hold' : ''}" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span></span></a>`;
  }
  async function load(append) {
    if (busy && append) return;
    busy = true; const id = ++reqId;
    if (!append) { state.offset = 0; $('#rows').innerHTML = Array.from({ length: 10 }, () => '<div class="r2 sk"><span></span><span class="skel" style="height:40px;border-radius:12px"></span></div>').join(''); }
    const p = new URLSearchParams({ sort: state.sort, dir: state.dir, limit: '30', offset: String(state.offset) });
    if (state.who) p.set('who', state.who); if (state.period) p.set('period', state.period); if (state.q) p.set('q', state.q);
    try {
      const r = await fetch(`${API}/api/explore?${p}`); const d = await r.json();
      if (id !== reqId) return;
      if (d.error) throw new Error(d.error);
      if (!append) state.max = Math.max(0, ...d.coins.map(c => c.fee_sol || 0));
      const html = d.coins.map((c, i) => row(c, state.offset + i)).join('');
      if (append) $('#rows').insertAdjacentHTML('beforeend', html); else $('#rows').innerHTML = html;
      state.offset += d.coins.length;
      $('#empty').hidden = d.total > 0;
      $('#more').hidden = state.offset >= d.total;
      $('#count').textContent = d.total ? `${state.offset.toLocaleString('en-US')} of ${d.total.toLocaleString('en-US')} coins` : '';
      const s = d.stats || {};
      countTo($('#st-n'), s.n || 0); if (s.n) $('#cap-n').textContent = s.n.toLocaleString('en-US'); countTo($('#st-sol'), Math.round(s.devsol || 0)); countTo($('#st-today'), s.today || 0);
    } catch (e) {
      if (id === reqId) $('#rows').innerHTML = `<p class="ex-empty">The list didn't load. Refresh in a moment.</p>`;
    } finally { if (id === reqId) busy = false; }
  }
  function countTo(el, to) {
    const from = +(el.dataset.v || 0); el.dataset.v = to; if (from === to) { el.textContent = to.toLocaleString('en-US'); return; }
    const t0 = performance.now(), step = t => { const k = Math.min(1, (t - t0) / 900), v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); el.textContent = v.toLocaleString('en-US'); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
  }

  document.querySelectorAll('.seg').forEach(g => g.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; state[g.dataset.key] = b.dataset.v; sync(); pushUrl(); load(false); }));
  document.querySelectorAll('.sorth').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    if (state.sort === k) state.dir = state.dir === 'asc' ? 'desc' : 'asc'; else { state.sort = k; state.dir = DEF_DIR[k]; }
    sync(); pushUrl(); load(false);
  }));
  $('#sortm').addEventListener('change', e => { const [s, d] = e.target.value.split(':'); state.sort = s; state.dir = d; sync(); pushUrl(); load(false); });
  let t = null;
  $('#exq').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); pushUrl(); load(false); }, 280); });
  $('#exf').addEventListener('submit', e => { e.preventDefault(); clearTimeout(t); state.q = $('#exq').value.trim(); pushUrl(); load(false); });
  $('#more').addEventListener('click', () => load(true));
  addEventListener('scroll', () => $('#nav').classList.toggle('scrolled', scrollY > 8), { passive: true });
  sync(); load(false);
  hitlog('view');
})();
