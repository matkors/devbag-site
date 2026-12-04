// DevBag UI. Vanilla JS. Data from the DevBag API (Cloudflare Worker).
(() => {
  const API = 'https://fee-receipts-api.dialbridge-booking-api.workers.dev';
  const $ = s => document.querySelector(s);
  // first-party traffic counts (no cookies; see worker hit()). Skipped on the local preview.
  const hitlog = (k, x) => { try { if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) return; const r = document.referrer ? new URL(document.referrer).host : null, q = new URLSearchParams(location.search); navigator.sendBeacon(API + '/api/hit', JSON.stringify({ k, p: location.pathname, r: r && r !== location.host ? r : null, s: q.get('utm_source') || q.get('ref') || null, x: x || null })); } catch {} };
  const form = $('#form'), input = $('#ca'), go = $('#go'), err = $('#err'), out = $('#result');
  const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let chart = null, share = null;
  const LIM = matchMedia('(max-width: 640px)').matches ? 6 : 12;

  // ---------- helpers ----------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const short = a => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '';
  const solFmt = (n, d) => {
    n = Number(n || 0);
    if (n > 0 && n < 0.0001 && d === undefined) return '<0.0001';
    const p = d ?? (n >= 100 ? 2 : n >= 1 ? 3 : 4);
    return n.toLocaleString('en-US', { minimumFractionDigits: p, maximumFractionDigits: p });
  };
  const usd = n => {
    n = Number(n || 0);
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M';
    if (n >= 1e4) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  };
  const dayY = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const dayS = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const ago = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
  const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  const solscan = a => `https://solscan.io/account/${a}`;
  const imgUrl = mint => `https://images.pump.fun/coin-image/${mint}?variant=86x86`;
  const img = (mint, cls = '') => `<img class="${cls}" src="${imgUrl(esc(mint))}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ph'}))">`;
  const linkFor = ca => `${location.pathname}?ca=${ca}`;
  const shortLink = ca => `${location.origin}${location.pathname}?c=${ca.slice(0, 8)}`;
  const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; t.setAttribute('role', 'status'); document.body.appendChild(t); setTimeout(() => t.remove(), 1800); };

  async function getJSON(path) {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(API + path);
      const j = await r.json().catch(() => ({ error: 'Bad response from the server.' }));
      if (r.status === 503 && i < 2) { await new Promise(s => setTimeout(s, 1200 * (i + 1) + Math.random() * 600)); continue; }
      return { ok: r.ok, data: j };
    }
  }

  // ---------- share image (PNG card for X) ----------
  const loadImg = src => new Promise(res => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  const rrect = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  async function shareCard(s) {
    await document.fonts.ready;
    const W = 1200, H = 675, c = document.createElement('canvas'); c.width = W * 2; c.height = H * 2;
    const g = c.getContext('2d'); g.scale(2, 2); g.textBaseline = 'alphabetic';
    const MINT = '#5ef0b0', INK = '#f2f4f1', BG = '#0a0d0c', RED = '#ff7a66', AMB = '#f5c26b', a = v => `rgba(242,244,241,${v})`;
    const TONE = { red: [RED, 'rgba(255,95,75,.1)', 'rgba(255,95,75,.3)'], mint: [MINT, 'rgba(94,240,176,.1)', 'rgba(94,240,176,.3)'], amber: [AMB, 'rgba(245,194,107,.1)', 'rgba(245,194,107,.3)'] };
    const ls = v => { try { g.letterSpacing = v; } catch {} };
    const font = (f, sp = '0px') => { g.font = f; ls(sp); };
    const wrap = (txt, max) => { const out = []; let line = ''; for (const w of String(txt).split(/\s+/)) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
    // background: near-black, one soft mint glow behind the panel
    g.fillStyle = BG; g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(900, 330, 0, 900, 330, 520); glow.addColorStop(0, 'rgba(94,240,176,0.075)'); glow.addColorStop(1, 'rgba(94,240,176,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    const [logo, pic] = await Promise.all([loadImg('brand-pfp.png').then(i => i || loadImg('logo.svg')), s.image ? loadImg(s.image.replace('86x86', '256x256')) : null]);
    // ---- left column
    const L = 72, CW = 560;
    if (logo) { g.save(); g.beginPath(); g.arc(L + 17, 75, 17, 0, Math.PI * 2); g.clip(); g.drawImage(logo, L, 58, 34, 34); g.restore(); }
    g.fillStyle = INK; font('600 19px Sora', '-0.2px'); g.fillText('DevBag', L + (logo ? 46 : 0), 82);
    let tx = L;
    if (pic) { g.save(); rrect(g, L, 156, 58, 58, 14); g.clip(); g.drawImage(pic, L, 156, 58, 58); g.restore(); tx = L + 74; }
    let z = 34; do { font(`700 ${z}px Sora`, '-0.7px'); z -= 2; } while (g.measureText(s.title).width > CW - (tx - L) - 10 && z > 18);
    g.fillStyle = INK; g.fillText(s.title, tx, 190);
    g.fillStyle = a(.5); font('500 14px "JetBrains Mono"'); g.fillText(s.sub, tx, 210);
    g.fillStyle = a(.62); font('400 17px Sora'); g.fillText(s.label, L, 282);
    // the number: digits big, unit small in mint
    const m = /^(.*?)\s*(SOL)$/.exec(s.value || ''), num = m ? m[1] : s.value, unit = m ? m[2] : '';
    let bz = num.length > 8 ? 78 : 92; font(`700 ${bz}px Sora`, `${-0.045 * bz}px`);
    while (g.measureText(num).width + (unit ? 140 : 0) > CW && bz > 48) { bz -= 4; font(`700 ${bz}px Sora`, `${-0.045 * bz}px`); }
    const vy = 288 + bz * 0.8; g.fillStyle = unit ? INK : (s.color || INK); g.fillText(num, L - 2, vy);
    if (unit) { const nw = g.measureText(num).width; font(`700 ${Math.round(bz / 2)}px Sora`, '-0.9px'); g.fillStyle = s.color || MINT; g.fillText(unit, L + nw + 12, vy); }
    let y = vy + 44;
    if (s.usd) { g.fillStyle = a(.7); font('500 22px "JetBrains Mono"'); g.fillText(s.usd, L, y); y += 12; }
    if (s.story) {
      font('400 19px Sora'); g.fillStyle = INK; const lines = []; 
      for (const sen of s.story.split(/(?<=[.!?])\s+/)) { const next = wrap((lines.length ? lines.join(' ') + ' ' : '') + sen.trim(), 470); if (next.length > 3) break; lines.splice(0, lines.length, next.join('\n')); }
      (lines[0] || '').split('\n').forEach((ln, i) => g.fillText(ln, L, y + 38 + i * 27));
    }
    font('400 15px Sora'); g.fillStyle = a(.55); const ft = 'Check any pump.fun dev · '; g.fillText(ft, L, 619);
    g.fillStyle = MINT; font('600 15px Sora'); g.fillText('devbag.org', L + (font('400 15px Sora'), g.measureText(ft).width), 619);
    // ---- right panel
    const pts = s.series || [], hasChart = pts.length > 2, barsOk = (s.bars || []).filter(b => b[1] >= 0.05), hasBars = !hasChart && barsOk.length > 1;
    const recRows = !hasChart && !hasBars && !s.series ? (s.rows || s.chips || []).slice(0, 6) : null;
    const pw = 452, ph = recRows ? 96 + recRows.length * 64 : H - 58 - 56, px = 676, py = recRows ? Math.round((H - ph) / 2) : 58, ix = px + 28, iw = pw - 56;
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 60; g.shadowOffsetY = 24; rrect(g, px, py, pw, ph, 22); g.fillStyle = '#101413'; g.fill(); g.restore();
    const pg = g.createLinearGradient(0, py, 0, py + ph); pg.addColorStop(0, 'rgba(255,255,255,.045)'); pg.addColorStop(1, 'rgba(255,255,255,.02)');
    rrect(g, px, py, pw, ph, 22); g.fillStyle = pg; g.fill(); g.strokeStyle = 'rgba(255,255,255,.09)'; g.lineWidth = 1; g.stroke();
    const pill = (t, tone, right, top) => {
      const [fg, bgc, bd] = TONE[tone] || TONE.amber; font('700 11.5px "JetBrains Mono"', '1.2px'); const txt = t.toUpperCase(), w = g.measureText(txt).width + 36;
      rrect(g, right - w, top, w, 28, 14); g.fillStyle = bgc; g.fill(); g.strokeStyle = bd; g.stroke();
      g.fillStyle = fg; g.beginPath(); g.arc(right - w + 14, top + 14, 3, 0, Math.PI * 2); g.fill(); g.fillText(txt, right - w + 24, top + 18.5); ls('0px');
    };
    if (hasBars) {
      g.fillStyle = a(.55); font('400 14px Sora'); g.fillText('Where the fees came from', ix, py + 38);
      const bars = barsOk.slice(0, 6), mx = Math.max(...bars.map(b => b[1]), 0.0001), step = Math.min(70, (ph - 90) / bars.length);
      bars.forEach(([n, v], k) => {
        const by = py + 92 + k * step; font('500 15px Sora'); g.fillStyle = INK; let nm = n; while (g.measureText(nm).width > 250 && nm.length > 4) nm = nm.slice(0, -2); if (nm !== n) nm += '…'; g.fillText(nm, ix, by);
        font('600 15px "JetBrains Mono"'); g.fillStyle = MINT; g.textAlign = 'right'; g.fillText(solFmt(v, v >= 100 ? 0 : 1) + ' SOL', ix + iw, by); g.textAlign = 'left';
        rrect(g, ix, by + 12, iw, 6, 3); g.fillStyle = 'rgba(255,255,255,0.06)'; g.fill(); rrect(g, ix, by + 12, Math.max(6, iw * v / mx), 6, 3); g.fillStyle = MINT; g.fill();
      });
      return new Promise(res => c.toBlob(res, 'image/png'));
    }
    if (recRows) { g.fillStyle = a(.55); font('400 14px Sora'); g.fillText('Track record', ix, py + 38); recRows.forEach(([k, v, tone], i) => { const yy = py + 70 + i * 64; g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(ix, yy, iw, 1); g.fillStyle = a(.55); font('400 16px Sora'); g.fillText(k, ix, yy + 40); g.fillStyle = tone === 'red' ? RED : INK; font('600 22px "JetBrains Mono"'); g.textAlign = 'right'; g.fillText(v, ix + iw, yy + 41); g.textAlign = 'left'; }); return new Promise(res => c.toBlob(res, 'image/png')); }
    g.fillStyle = a(.55); font('400 14px Sora'); g.fillText('Market cap', ix, py + 38);
    if (s.pill) pill(s.pill.t, s.pill.tone, ix + iw, py + 20);
    g.fillStyle = INK; font('600 34px Sora', '-1px'); g.fillText(s.mcapText || '', ix, py + 92);
    const vw = g.measureText(s.mcapText || '').width;
    font('600 14px "JetBrains Mono"'); if (s.down != null) { g.fillStyle = s.down > 1 ? (s.down >= 80 ? RED : a(.55)) : MINT; g.fillText(s.down > 1 ? `−${s.down >= 99 ? s.down.toFixed(1) : Math.round(s.down)}% from peak` : 'at its peak', ix + vw + 12, py + 92); }
    let ry = py + 128;
    if (hasChart) {
      const cy = py + 132, CH = 250, n = pts.length - 1, mx = Math.max(...pts.map(p => p.m)) * 1.08;
      const X = i => ix + i / n * iw, Y = v => cy + CH - v / mx * CH;
      g.strokeStyle = 'rgba(255,255,255,.06)'; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(ix, cy + CH / 3 * k); g.lineTo(ix + iw, cy + CH / 3 * k); g.stroke(); }
      const line = new Path2D(); pts.forEach((p, i) => i ? line.lineTo(X(i), Y(p.m)) : line.moveTo(X(i), Y(p.m)));
      const area = new Path2D(line); area.lineTo(ix + iw, cy + CH); area.lineTo(ix, cy + CH); area.closePath();
      const fg = g.createLinearGradient(0, cy, 0, cy + CH); fg.addColorStop(0, 'rgba(94,240,176,.28)'); fg.addColorStop(1, 'rgba(94,240,176,0)'); g.fillStyle = fg; g.fill(area);
      g.strokeStyle = MINT; g.lineWidth = 2.4; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(line); g.lineWidth = 1;
      // a label on a dark chip, so it stays readable when it lands on the line
      const tag = (txt, x, yy, col, left) => { font('500 11.5px "JetBrains Mono"'); const w = g.measureText(txt).width + 14, x0 = left ? x - w : x; rrect(g, x0, yy - 13, w, 20, 6); g.fillStyle = 'rgba(10,13,12,.88)'; g.fill(); g.fillStyle = col; g.fillText(txt, x0 + 7, yy + 1); };
      let pk = 0; pts.forEach((p, i) => { if (p.m > pts[pk].m) pk = i; });
      const pxk = X(pk), pyk = Y(pts[pk].m);
      if (s.claim && s.claim.i != null) {
        const cx = X(s.claim.i), cyy = Y(pts[s.claim.i].m), left = cx > ix + iw - 190, up = cyy > cy + 70;
        const ly = up ? cyy - 46 : cyy + 52, lx = left ? cx - 40 : cx + 40;
        g.strokeStyle = '#ff6a55'; g.setLineDash([3, 4]); g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cyy); g.lineTo(lx, ly + (up ? 6 : -10)); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
        tag(`Dev claimed ${solFmt(s.claim.sol, 1)} SOL`, left ? lx - 4 : lx + 4, ly, RED, left);
        g.beginPath(); g.arc(cx, cyy, 5.5, 0, Math.PI * 2); g.fillStyle = '#ff6a55'; g.fill(); g.strokeStyle = BG; g.lineWidth = 2.5; g.stroke(); g.lineWidth = 1;
      }
      g.beginPath(); g.arc(pxk, pyk, 5, 0, Math.PI * 2); g.fillStyle = BG; g.fill(); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.lineWidth = 1;
      tag(`Peak ${s.peakText}`, pxk > ix + iw - 150 ? pxk - 12 : pxk + 12, pyk + 4, INK, pxk > ix + iw - 150);
      ry = cy + CH + 26;
    }
    (s.rows || []).slice(0, hasChart ? 3 : 6).forEach(([k, v, tone], i) => {
      const yy = ry + i * 44; g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(ix, yy, iw, 1);
      g.fillStyle = a(.55); font('400 14.5px Sora'); g.fillText(k, ix, yy + 28);
      g.fillStyle = tone === 'red' ? RED : tone === 'mint' ? MINT : INK; font('600 14.5px "JetBrains Mono"'); g.textAlign = 'right'; g.fillText(v, ix + iw, yy + 28); g.textAlign = 'left';
    });
    return new Promise(res => c.toBlob(res, 'image/png'));
  }
  // ---------- share dialog: post the card on X with or without the link, or save it ----------
  // X can't take an image from another site, so: phones use the share sheet (image goes in as a photo); computers copy it to paste.
  const touch = () => matchMedia('(pointer: coarse)').matches;
  const cardFile = blob => new File([blob], `devbag-${(share.file || 'coin').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`, { type: 'image/png' });
  async function copyCard(blob) { try { if (navigator.clipboard && window.ClipboardItem) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); return true; } } catch {} return false; }
  function downloadCard(blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = cardFile(blob).name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  let dlg = null;
  function shareDialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog'); dlg.className = 'share-dlg'; dlg.setAttribute('aria-labelledby', 'sd-h');
    dlg.innerHTML = `<div class="sd-top"><h3 id="sd-h">Share this check</h3><button type="button" class="sd-x" data-sd="close" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>
      <div class="sd-frame"><img class="sd-card" alt="The share card"><div class="sd-wait">Making the card…</div></div>
      <div class="sd-main"><button type="button" class="btn primary" data-sd="img">${X_ICO}Post the image</button><button type="button" class="btn" data-sd="link">${X_ICO}Post with link</button></div>
      <div class="sd-more"><button type="button" class="btn ghost" data-sd="dl">Download</button><button type="button" class="btn ghost" data-sd="copy">Copy image</button><button type="button" class="btn ghost" data-sd="copylink">Copy link</button></div>
      <p class="sd-note"></p>`;
    document.body.appendChild(dlg);
    dlg.addEventListener('click', async e => {
      if (e.target === dlg) { dlg.close(); return; }
      const b = e.target.closest('[data-sd]'); if (!b) return;
      const act = b.dataset.sd; if (act === 'close') { dlg.close(); return; }
      hitlog('share', act);
      const blob = share.blob || (share.blob = await shareCard(share));
      if (act === 'dl') { downloadCard(blob); return; }
      if (act === 'copy') { toast(await copyCard(blob) ? 'Image copied' : 'Copy is blocked here. Use Download.'); return; }
      if (act === 'copylink') { navigator.clipboard.writeText(share.link).then(() => toast('Link copied')); return; }
      const withLink = act === 'link';
      if (touch() && navigator.canShare) {
        const f = cardFile(blob);
        if (navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], text: withLink ? `${share.post}\n\n${share.link}` : share.post }); return; } catch (err) { if (err.name === 'AbortError') return; } }
      }
      const copied = await copyCard(blob);
      window.open(`https://x.com/intent/post?text=${encodeURIComponent(share.post)}${withLink ? `&url=${encodeURIComponent(share.link)}` : ''}`, '_blank', 'noopener');
      toast(copied ? `Card copied. In X, press ${/Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl'}+V to add it.` : 'X is open. Download the card and add it to your post.');
    });
    return dlg;
  }
  async function openShare() {
    if (!share) return;
    const d = shareDialog(), img = d.querySelector('.sd-card');
    d.querySelector('.sd-note').textContent = touch() ? 'Pick X in the share menu and the card goes in as a photo.' : "X doesn't let websites attach images, so we copy the card for you. When X opens, press Ctrl+V to add it.";
    d.classList.remove('ready'); img.removeAttribute('src');
    d.showModal();
    const blob = share.blob || (share.blob = await shareCard(share));
    img.src = URL.createObjectURL(blob); img.onload = () => d.classList.add('ready');
  }
  const X_ICO = '<svg class="xi" viewBox="0 0 24 24" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.3L5.3 21H2.2l7.3-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z" fill="currentColor"/></svg>';
  const prepCard = () => { if (share && !share.blob) setTimeout(() => shareCard(share).then(b => { if (share) share.blob = b; }), 600); };
  async function saveImage() {
    if (!share) return;
    const blob = share.blob || (share.blob = await shareCard(share));
    try {
      if (navigator.clipboard && window.ClipboardItem && matchMedia('(pointer: fine)').matches) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Image copied. Paste it into your post.'); }
    } catch { /* download below */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `devbag-${(share.file || 'coin').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-copy]');
    if (c) { navigator.clipboard.writeText(c.dataset.copy).then(() => toast('Copied')); return; }
    const ex = e.target.closest('[data-ca]');
    if (ex && !e.metaKey && !e.ctrlKey) { e.preventDefault(); input.value = ex.dataset.ca; run(ex.dataset.ca); return; }
    if (e.target.closest('[data-share]')) navigator.clipboard.writeText(location.href).then(() => toast('Link copied'));
    if (e.target.closest('[data-alerts]')) { e.preventDefault(); if (canNotify() && Notification.permission === 'default') Notification.requestPermission().then(pm => { hitlog('watch', 'alerts-' + pm); showWatch(true); if (pm === 'granted') toast('Alerts on. Keep a DevBag tab open and we will tell you when a dev sells.'); }); else if (canNotify() && Notification.permission === 'denied') toast('Your browser blocked alerts for this site. Allow them in the site settings.'); return; }
    const wb = e.target.closest('[data-watch]');
    if (wb) { toggleWatch(wb); return; }
    if (e.target.closest('[data-save]')) openShare();
    if (e.target.closest('[data-post]')) openShare();
    const more = e.target.closest('[data-more]');
    if (more) { document.querySelectorAll('.tiles [hidden]').forEach(r => r.hidden = false); more.remove(); }
    const sc = e.target.closest('[data-scroll]');
    if (sc) { e.preventDefault(); if (document.body.classList.contains('has-result')) goHome(false, true); glide(document.querySelector(sc.getAttribute('href'))); }
    if (e.target.closest('[data-focus]')) { e.preventDefault(); if (document.body.classList.contains('has-result')) goHome(false, true); glide(0, () => input.focus({ preventScroll: true })); }
    if (e.target.closest('.brand')) { e.preventDefault(); goHome(); }
  });
  // In-page moves always glide (Matt: buttons must scroll, never jump), even when the OS asks for reduced motion.
  function glide(target, done) {
    const to = typeof target === 'number' ? target : target ? target.getBoundingClientRect().top + scrollY - 20 : null;
    if (to == null) return;
    const from = scrollY, dist = to - from, t0 = performance.now(), dur = Math.min(900, 450 + Math.abs(dist) * 0.15);
    if (Math.abs(dist) < 2) { done && done(); return; }
    const step = t => { const k = Math.min(1, (t - t0) / dur); scrollTo(0, from + dist * (1 - Math.pow(1 - k, 4))); if (k < 1) requestAnimationFrame(step); else done && done(); };
    requestAnimationFrame(step);
  }
  form.addEventListener('submit', e => { e.preventDefault(); run(input.value); });
  input.addEventListener('paste', () => setTimeout(() => { if (B58.test(parse(input.value))) run(input.value); }, 0));
  addEventListener('popstate', () => { const ca = new URLSearchParams(location.search).get('ca'); if (ca) { input.value = ca; run(ca, true); } else goHome(true); });
  const setError = msg => { err.textContent = msg || ''; err.hidden = !msg; };
  const parse = raw => (raw || '').trim().replace(/^https?:\/\/\S*?\/(coin\/|token\/|account\/|address\/)?/i, '').split(/[?#\s/]/)[0];

  function goHome(fromHistory, keepScroll) {
    document.body.classList.remove('has-result'); out.hidden = true; out.innerHTML = ''; setError(''); input.value = '';
    if (chart) { chart.remove(); chart = null; }
    if (!fromHistory) history.pushState(null, '', location.pathname);
    document.title = "DevBag: check the dev's bag";
    if (!keepScroll) scrollTo(0, 0);
  }

  // ---------- recent checks ----------
  const RK = 'fr_recent';
  const getRecent = () => { try { return JSON.parse(localStorage.getItem(RK)) || []; } catch { return []; } };
  function addRecent(ca, name) { try { localStorage.setItem(RK, JSON.stringify([{ ca, name }, ...getRecent().filter(x => x.ca !== ca)].slice(0, 5))); } catch {} showRecent(); }
  function showRecent() {
    const el = $('#recent'), list = getRecent();
    el.hidden = !list.length;
    el.innerHTML = list.length ? `<span>Recent</span>${list.map(x => `<button type="button" data-ca="${esc(x.ca)}">${esc(x.name || short(x.ca))}</button>`).join('')}` : '';
  }

  // ---------- watchlist (saved on this device; moves to accounts later) ----------
  const WK = 'devbag_watch';
  const getWatch = () => { try { return JSON.parse(localStorage.getItem(WK)) || []; } catch { return []; } };
  const setWatch = l => { try { localStorage.setItem(WK, JSON.stringify(l.slice(0, 30))); } catch {} };
  const isWatched = m => getWatch().some(x => x.mint === m);
  const STAR = on => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  const watchBtn = d => `<button type="button" class="btn watch${isWatched(d.mint) ? ' on' : ''}" data-watch="${esc(d.mint)}" data-wname="${esc(d.name)}" data-wsym="${esc(d.symbol)}" data-wdev="${d.safety && d.safety.devNowPct != null ? d.safety.devNowPct : ''}" data-wcash="${(d.cashOuts || []).reduce((a, c) => Math.max(a, +c.t || 0), 0)}" aria-pressed="${isWatched(d.mint)}">${STAR(isWatched(d.mint))}<span>${isWatched(d.mint) ? 'Watching' : 'Watch'}</span></button>`;
  function toggleWatch(btn) {
    const m = btn.dataset.watch, l = getWatch(), on = !l.some(x => x.mint === m);
    const num = v => v === '' || v == null ? null : +v;
    setWatch(on ? [{ mint: m, name: btn.dataset.wname, symbol: btn.dataset.wsym, at: Date.now(), devPct: num(btn.dataset.wdev), cashTs: num(btn.dataset.wcash) }, ...l] : l.filter(x => x.mint !== m));
    hitlog('watch', on ? 'on' : 'off');
    btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); btn.innerHTML = `${STAR(on)}<span>${on ? 'Watching' : 'Watch'}</span>`;
    toast(on ? (canNotify() && Notification.permission !== 'granted' ? 'Watching. Turn on alerts on the home page to hear when the dev sells.' : 'Watching. We will tell you if the dev sells or cashes out.') : 'Removed from your watchlist.');
    showWatch();
  }
  // Dev-sell alerts: the server re-reads each watched coin's dev balance and fee cash-outs every ~10 minutes; this device
  // compares them with what it saw last. Alerts show while a DevBag tab is open (no push server yet).
  const canNotify = () => 'Notification' in window;
  const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9zM10 19a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  function alertsFrom(l, by) {
    const out = []; let changed = false;
    for (const x of l) {
      const c = by.get(x.mint); if (!c || !c.dev_checked) continue;
      const nm = x.name || c.name || short(x.mint);
      if (c.dev_pct != null) {
        if (x.devPct == null || c.dev_pct > x.devPct) { x.devPct = c.dev_pct; changed = true; }
        else if (x.devPct - c.dev_pct >= 0.25) { out.push({ x, t: `${nm}: the dev just sold ${pctF(x.devPct - c.dev_pct)} of the supply`, b: `The launch wallet now holds ${pctF(c.dev_pct)}.` }); x.devPct = c.dev_pct; x.sold = Date.now(); changed = true; }
      }
      if (c.last_cash_ts) {
        if (x.cashTs == null) { x.cashTs = c.last_cash_ts; changed = true; }
        else if (c.last_cash_ts > x.cashTs) { out.push({ x, t: `${nm}: the fee wallet just cashed out`, b: "Creator fees were collected from this coin's fee wallet." }); x.cashTs = c.last_cash_ts; x.cashed = Date.now(); changed = true; }
      }
    }
    if (changed) setWatch(l);
    return out;
  }
  function fire(a) {
    toast(a.t);
    if (canNotify() && Notification.permission === 'granted') {
      try { const n = new Notification(a.t, { body: a.b, icon: `https://images.pump.fun/coin-image/${a.x.mint}?variant=86x86`, tag: a.x.mint }); n.onclick = () => { window.focus(); run(a.x.mint); n.close(); }; } catch {}
    }
  }
  async function showWatch(quiet) {
    const el = $('#watch'); if (!el) return;
    const l = getWatch();
    if (!l.length) { el.hidden = true; el.innerHTML = ''; return; }
    const DAY = 864e5, now = Date.now();
    const row = (x, c) => {
      const delta = c && c.prev_sol != null ? c.fee_sol - c.prev_sol : null, who = c && c.recipient === 'holders' ? 'holders got' : 'dev made';
      const flag = x.sold > now - DAY ? '<i class="wc-f red">Dev sold</i>' : x.cashed > now - DAY ? '<i class="wc-f amber">Fees cashed out</i>' : c && c.dev_pct != null && c.dev_launch_pct > 0.05 && c.dev_pct < c.dev_launch_pct * 0.1 ? '<i class="wc-f red">Dev sold out</i>' : '';
      return `<a class="wc" href="${linkFor(x.mint)}" data-ca="${esc(x.mint)}">${img(x.mint, 'av')}<span class="wc-t"><b>${esc(x.name || short(x.mint))}</b><em>${c ? `${usd(c.mcap_usd)} mcap` : `$${esc(x.symbol || '')}`}</em>${flag}</span>${c && c.fee_sol > 0 ? `<span class="wc-v"><b class="${c.recipient === 'holders' ? 'hold' : ''}">${solFmt(c.fee_sol, c.fee_sol >= 100 ? 0 : 1)} SOL</b><em>${delta > 0.05 ? `+${solFmt(delta, delta >= 100 ? 0 : 1)} today` : who}</em></span>` : ''}</a>`;
    };
    const head = () => `<div class="wl-h">${STAR(true)}<span>Watching</span><small>${l.length}</small>${canNotify() ? `<button type="button" class="wl-al${Notification.permission === 'granted' ? ' on' : ''}" data-alerts title="Alerts show while DevBag is open in a tab">${BELL}<span>${Notification.permission === 'granted' ? 'Alerts on' : Notification.permission === 'denied' ? 'Alerts blocked' : 'Turn on alerts'}</span></button>` : ''}</div>`;
    el.hidden = false;
    if (!quiet || !el.querySelector('.wl-row')) el.innerHTML = `${head()}<div class="wl-row">${l.map(x => row(x, null)).join('')}</div>`;
    try {
      const { data } = await getJSON(`/api/watch?m=${l.map(x => x.mint).join(',')}`);
      const by = new Map((data.coins || []).map(c => [c.mint, c]));
      alertsFrom(l, by).forEach(fire);
      el.innerHTML = `${head()}<div class="wl-row">${l.map(x => row(x, by.get(x.mint))).join('')}</div>`;
    } catch {}
  }
  setInterval(() => { if (!document.hidden && getWatch().length) showWatch(true); }, 90e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && getWatch().length) showWatch(true); });

  // ---------- lookup ----------
  async function run(raw, fromHistory) {
    const ca = parse(raw);
    setError('');
    if (!B58.test(ca)) { setError("That doesn't look like a Solana address. Paste the coin's CA (it usually ends in \"pump\") or a dev wallet."); input.focus(); return; }
    input.value = ca;
    if (!fromHistory) history.pushState(null, '', linkFor(ca));
    document.body.classList.add('has-result');
    go.disabled = true; go.textContent = 'Checking…';
    skeleton(); scrollTo({ top: 0 });
    try {
      const { ok, data } = await getJSON(`/api/lookup?ca=${encodeURIComponent(ca)}`);
      if (!ok || data.error) { out.hidden = true; out.innerHTML = ''; setError(data.error || 'Something went wrong. Try again.'); return; }
      if (data.kind === 'wallet') renderWallet(data); else renderCoin(data);
      hitlog('check', data.kind);
      addRecent(ca, data.kind === 'wallet' ? 'Wallet ' + short(ca) : data.name);
    } catch {
      out.hidden = true; setError("Couldn't reach the server. Check your connection and try again.");
    } finally { go.disabled = false; go.textContent = 'Check dev'; }
  }

  function skeleton() {
    out.hidden = false;
    out.innerHTML = `<div class="dash">
      <div class="card c-head"><div class="skel" style="width:60px;height:60px;border-radius:50%"></div><div style="flex:1"><div class="skel" style="height:22px;width:30%;margin-bottom:10px"></div><div class="skel" style="height:14px;width:45%"></div></div></div>
      <div class="card c-earn"><div class="skel" style="height:14px;width:30%;margin-bottom:14px"></div><div class="skel" style="height:56px;width:60%;margin-bottom:20px"></div><div class="skel" style="height:120px"></div></div>
      <div class="card c-flags"><div class="skel" style="height:14px;width:40%;margin-bottom:16px"></div><div class="skel" style="height:40px;margin-bottom:8px"></div><div class="skel" style="height:40px;margin-bottom:8px"></div><div class="skel" style="height:40px"></div></div>
      <div class="card c-chart"><div class="skel" style="height:300px"></div></div></div>`;
  }

  // Daily fee bars (last 30 days with fees, padded so a one-day coin still looks like a chart)
  function barsHTML(daily) {
    if (!daily || !daily.length) return '';
    const ds = daily.slice().sort((a, b) => a.day.localeCompare(b.day)).slice(-30);
    const tot = ds.reduce((a, d) => a + d.sol, 0) || 1, max = Math.max(...ds.map(d => d.sol));
    if (ds.length < 3) {
      // tiny days (under 1% of the total) fold into one row so the real story stays readable
      const big = ds.filter(d => d.sol / tot >= 0.01), small = ds.filter(d => d.sol / tot < 0.01), sSum = small.reduce((a, d) => a + d.sol, 0);
      const row = (label, v) => `<div class="day"><span>${label}</span><i><b style="width:${Math.max(2, v / max * 100)}%"></b></i><em>${solFmt(v)} SOL · ${v / tot < 0.01 ? '<1' : Math.round(v / tot * 100)}%</em></div>`;
      return `<div class="fx-sum"><b>${solFmt(tot, tot >= 100 ? 0 : 1)} SOL</b><span>over ${ds.length} day${ds.length > 1 ? 's' : ''} with fees</span></div><div class="days" role="img" aria-label="Fees per day">${big.map(d => row(dayS(d.day + 'T00:00:00Z'), d.sol)).join('')}${small.length ? row(`${small.length} other day${small.length > 1 ? 's' : ''}`, sSum) : ''}</div>`;
    }
    const pk = ds.reduce((a, d, i) => d.sol > ds[a].sol ? i : a, 0), pkL = pk / (ds.length - 1) * 100;
    const bars = ds.map((d, i) => `<div class="fx-b${i === pk ? ' pk' : ''}" style="--h:${Math.max(2, (d.sol / max) * 100)}%;--i:${i}" data-tip="${dayS(d.day + 'T00:00:00Z')} · ${solFmt(d.sol)} SOL"></div>`).join('');
    const mid = ds[Math.floor(ds.length / 2)];
    return `<div class="fx-sum"><b>${solFmt(tot, tot >= 100 ? 0 : 1)} SOL</b><span>over ${ds.length} days with fees</span></div>
      <div class="fx" role="img" aria-label="Fees earned per day. Best day ${dayS(ds[pk].day + 'T00:00:00Z')} with ${solFmt(ds[pk].sol)} SOL">
        <div class="fx-grid"><i><em>${solFmt(max, max >= 10 ? 0 : 1)}</em></i><i><em>${solFmt(max / 2, max >= 20 ? 0 : 1)}</em></i><i></i></div>
        <div class="fx-pk" style="--x:${pkL.toFixed(1)}%">${ds[pk].sol / tot >= 0.6 ? `<b>${ds[pk].sol / tot >= 0.995 ? 'Nearly all of it' : Math.round(ds[pk].sol / tot * 100) + '% of it'}</b><span>on ${dayS(ds[pk].day + 'T00:00:00Z')}</span>` : `<b>${solFmt(ds[pk].sol, ds[pk].sol >= 10 ? 0 : 1)} SOL</b><span>best day · ${dayS(ds[pk].day + 'T00:00:00Z')}</span>`}</div>
        <div class="fx-bars">${bars}</div></div>
      <div class="fx-x"><span>${dayS(ds[0].day + 'T00:00:00Z')}</span><span>${dayS(mid.day + 'T00:00:00Z')}</span><span>${dayS(ds[ds.length - 1].day + 'T00:00:00Z')}</span></div>`;
  }

  const sev = { exit: 'red', crashclaim: 'amber', devbuy: 'red', bundle: 'red', bundlers: 'red', serial: 'amber', devbag: 'amber', top10: 'amber', split: 'sky', mode: 'sky', shared: 'amber' };

  function track(sl, coins, cur) {
    if (!sl) return '';
    const cs = (coins || []).filter(c => c.athMcapUsd > 0).sort((a, b) => (a.created || 0) - (b.created || 0)).slice(-40);
    const top = Math.max(...cs.map(c => c.athMcapUsd), 1e5), lo = 3, span = Math.log10(top) - lo;
    const hy = v => Math.max(2, Math.min(100, (Math.log10(Math.max(v, 1e3)) - lo) / span * 100));
    const n = sl.sampled, g = sl.graduated, dead = sl.underTenK, many = sl.launched >= 8 && sl.spanDays && sl.spanDays <= 30;
    // one plain sentence first: what kind of launcher is this?
    const verdict = n < 2 ? 'This is the only coin we found from this wallet. No history to judge yet.'
      : dead / n >= 0.6 ? `<b class="bad">${dead} of ${n} coins never passed $10k.</b> Most of what this wallet launches goes nowhere.`
      : g / n >= 0.5 ? `<b class="good">${g} of ${n} coins graduated.</b> This wallet's coins usually catch on.`
      : `<b>Mixed record:</b> ${g} of ${n} graduated and ${dead} never passed $10k.`;
    const tail = many ? ` It launched ${sl.launched.toLocaleString('en-US')}${sl.countIsMinimum ? '+' : ''} coins in ${sl.spanDays} days.` : '';
    const ticks = [1e4, 1e5, 1e6, 1e7, 1e8].filter(v => v <= top * 1.05);
    const tl = v => v >= 1e6 ? `$${v / 1e6}M` : `$${v / 1e3}k`;
    const strip = cs.length >= 2 ? `<div class="tk-strip" role="img" aria-label="Peak market cap of each coin this wallet launched">
        ${ticks.map(v => `<div class="tk-line${v === 1e4 ? ' dead' : ''}" style="--y:${hy(v).toFixed(1)}%"><em>${tl(v)}</em></div>`).join('')}
        ${cs.map(c => `<a class="tk-c${c.graduated ? ' g' : ''}${c.mint === cur ? ' cur' : ''}" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}" style="--h:${hy(c.athMcapUsd).toFixed(1)}%" data-tip="${esc(c.name)} · peaked at ${usd(c.athMcapUsd)}${c.graduated ? ' · graduated' : ''}"></a>`).join('')}</div>
      <p class="tk-cap">Each bar is one coin it launched, oldest to newest. The taller the bar, the higher that coin's market cap peaked. Tap one to check it.</p>
      <div class="tk-key"><span><i class="g"></i>Graduated</span><span><i></i>Never graduated</span><span><i class="cur"></i>This coin</span><span><i class="dead"></i>$10k line</span></div>` : '';
    const st = (k, v, tone) => `<div class="tk-s ${tone || ''}"><b>${v}</b><span>${k}</span></div>`;
    return `<div class="tk-h"><h3>Launch wallet's track record</h3><span>${sl.launched.toLocaleString('en-US')}${sl.countIsMinimum ? '+' : ''} coin${sl.launched === 1 ? '' : 's'}</span></div>
      <p class="tk-v">${verdict}${tail}</p>
      ${strip}
      <div class="tk-stats">${st('graduated', `${g}<small> of ${n}</small>`, n && g / n >= 0.5 ? 'good' : '')}${st('never passed $10k', `${dead}<small> of ${n}</small>`, n && dead / n >= 0.5 ? 'bad' : '')}${st('best peak', usd(sl.bestAthUsd))}</div>`;
  }
  // Quick safety checks: the things traders look up first (did the dev sell, can supply change, who holds it)
  const CK = { ok: '<svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    warn: '<svg viewBox="0 0 24 24"><path d="M12 7v6M12 17v.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
    bad: '<svg viewBox="0 0 24 24"><path d="M7.5 7.5l9 9M16.5 7.5l-9 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    info: '<svg viewBox="0 0 24 24"><path d="M12 11v6M12 7v.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>' };
  const pctF = v => v == null ? '?' : v >= 10 ? v.toFixed(0) + '%' : v >= 0.1 ? v.toFixed(1) + '%' : v > 0 ? '<0.1%' : '0%';
  const devState = d => { const now = d.safety && d.safety.devNowPct, L = d.launch ? d.launch.devPct : 0; if (now == null) return null; return { now, L, sold: L > 0.05 && now < L * 0.1 }; };
  const LOCK = on => on ? '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.5" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  const SEVN = { red: 'High', amber: 'Watch', sky: 'Note' };

  // ---------- the verdict: one stamp + one plain sentence about what the dev actually did ----------
  // Facts only, all from the lookup: fees earned, fee claims (only counted as this coin's when the fee wallet earned from nothing else),
  // the dev's launch buy vs what they hold now, and how far the coin is below its peak. Used by the result page, the hero preview,
  // the share image and the X post, so they always say the same thing.
  function story(d) {
    const e = d.earnings || {}, rcp = e.note === 'no-fee' ? 'none' : d.recipient;
    if (rcp !== 'dev' && rcp !== 'shared') return null;
    const earned = +e.thisCoinSol || 0, sf = d.safety || {}, L = d.launch ? +d.launch.devPct || 0 : 0, now = sf.devNowPct;
    const mc = (d.market && d.market.mcapUsd) || 0, ath = Math.max((d.market && d.market.athMcapUsd) || 0, mc), dd = ath > 0 ? 1 - mc / ath : 0;
    const pctDown = f => f >= 0.99 ? (Math.floor(f * 1000) / 10).toFixed(1) : String(Math.round(f * 100));   // never round 99.6% up to "100%"
    const sold = now != null && L > 0.05 && now < L * 0.1, holds = now != null && L > 0.05 && now >= L * 0.9;
    // the fee wallet earned only from this coin, so its claims are this coin's. Only for a plain wallet: pump.fun fee-sharing accounts pay out
    // by distribution, which never shows up as a claim, so 'none claimed' would be false there.
    const solo = d.receiverKind === 'wallet' && earned > 0 && (+e.allCoinsSol || 0) <= earned * 1.05;
    const full = d.cashOutsComplete === true, atl = full ? '' : 'at least ';   // partial claim lists only ever give a lower bound
    const t0 = d.launchedAt ? Date.parse(d.launchedAt) : 0, claims = (d.cashOuts || []).filter(c => c.t >= t0);
    const claimed = claims.reduce((a, c) => a + c.sol, 0), all = solo && earned >= 1 && claimed >= earned * 0.95;
    // when did the price break: first chart bar after the peak that sits 80%+ below it; the drop is measured at the biggest claim after that
    const bars = (d.chart || []).filter(b => b.c > 0); let pk = 0; bars.forEach((b, i) => { if ((b.h || b.c) > (bars[pk].h || bars[pk].c)) pk = i; });
    const peakV = bars.length ? (bars[pk].h || bars[pk].c) : 0, brk = bars.slice(pk).find(b => b.c <= peakV * 0.2);
    const after = brk ? claims.filter(c => c.t >= brk.t) : [], afterSol = after.reduce((a, c) => a + c.sol, 0);
    const big = after.reduce((m, c) => !m || c.sol > m.sol ? c : m, null), at = big ? bars.filter(b => b.t <= big.t).pop() : null;
    const fall = at && peakV ? 1 - at.c / peakV : 0, crashClaim = solo && afterSol >= 1 && fall >= 0.8;
    const S = v => solFmt(v, v >= 100 ? 0 : 1);
    // the stamp: one call, the most telling fact wins
    let stamp = null;
    if (sold && dd >= 0.8) stamp = { t: 'Dev sold out', tone: 'red' };
    else if (sold) stamp = { t: 'Dev sold', tone: 'amber' };
    else if (all) stamp = { t: 'Fees cashed out', tone: 'amber' };
    else if (holds && L >= 1) stamp = { t: 'Dev still holding', tone: 'mint' };
    else if (solo && full && earned >= 1 && claimed < earned * 0.05) stamp = { t: 'Fees unclaimed', tone: 'mint' };
    // the sentence
    const parts = [];
    if (all) parts.push('The dev has claimed <strong>all of it</strong>.');
    else if (solo && claimed >= 0.5) parts.push(`The dev has claimed ${atl}<strong>${S(claimed)} SOL</strong> of it.`);
    else if (solo && full && earned >= 1) parts.push('None of it has been claimed yet.');
    if (crashClaim) parts.push(`${full ? '' : 'At least '}<strong>${S(afterSol)} SOL</strong> came out after the price had fallen ${pctDown(fall)}% from its peak.`);
    if (sold) parts.push(`The dev sold the <strong>${pctF(L)}</strong> they bought at launch.`);
    else if (holds && L >= 0.5) parts.push(`The dev still holds the ${pctF(L)} they bought at launch.`);
    const flags = [];
    if (sold && dd >= 0.8) flags.push({ id: 'exit', text: `The dev sold everything they bought at launch, and the coin is ${pctDown(dd)}% below its peak.` });
    if (crashClaim) flags.push({ id: 'crashclaim', text: `The dev claimed ${atl}${S(afterSol)} SOL in fees after the price had already fallen ${pctDown(fall)}% from its peak.` });
    // the X post: the same facts, no markup
    const x = [];
    if (sold) x.push(`sold their ${pctF(L)} bag`);
    if (crashClaim) x.push(`claimed ${atl}${S(afterSol)} SOL after the price fell ${pctDown(fall)}%`);
    else if (all) x.push('claimed all of it');
    return { stamp, line: parts.join(' '), flags, x, crash: crashClaim, down: dd >= 0.5 ? pctDown(dd) : null };
  }
  // what the share card's chart panel needs: hourly closes plus a point at the high of any candle that spiked, the biggest claim,
  // a pill, a plain story sentence and three rows of facts. Rows only say what the data proves (claims only for a plain wallet).
  function cardData(d, rcp, say, st, nFlags) {
    const bars = (d.chart || []).filter(b => b.c > 0), mc = (d.market && d.market.mcapUsd) || 0;
    const series = [];
    bars.forEach((b, i) => { const prev = i ? bars[i - 1].c : b.c; if (b.h && b.h > Math.max(prev, b.c) * 1.15) series.push({ t: b.t + 1800e3, m: b.h * 1e9 }); series.push({ t: b.t + 3600e3, m: b.c * 1e9 }); });
    if (series.length && mc > 0) series.push({ t: Date.now(), m: mc });
    const ath = Math.max((d.market && d.market.athMcapUsd) || 0, mc, ...series.map(p => p.m)), down = ath > 0 ? 100 - mc / ath * 100 : null;
    const e = d.earnings || {}, earned = +e.thisCoinSol || 0, solo = rcp === 'dev' && d.receiverKind === 'wallet' && earned > 0 && (+e.allCoinsSol || 0) <= earned * 1.05;
    const t0 = d.launchedAt ? Date.parse(d.launchedAt) : 0, claims = solo ? (d.cashOuts || []).filter(c => c.t >= t0) : [];
    const claimed = claims.reduce((s, c) => s + c.sol, 0), big = claims.reduce((m, c) => !m || c.sol > m.sol ? c : m, null);
    let claim = null;
    if (big && big.sol >= 0.5 && series.length > 2) { let i = series.findIndex(p => p.t >= big.t); if (i < 0) i = series.length - 1; claim = { i, sol: big.sol }; }
    const ds = devState(d), atl = d.cashOutsComplete === true ? '' : 'at least ';
    const rows = [['Peak market cap', usd(ath)]];
    if (rcp === 'holders') rows.push(['Fees go to', 'Holders', 'mint']);
    else if (rcp === 'traders') rows.push(['Fees go to', 'Traders (cashback)', 'mint']);
    else if (d.receiverKind === 'feeshare') rows.push(['Fees go to', 'Fee-sharing account']);
    else if (solo && claimed >= 0.01) rows.push(['Claimed so far', `${atl}${solFmt(claimed, claimed >= 100 ? 0 : 1)} SOL`, claimed >= earned * 0.95 ? 'red' : '']);
    else if (solo && d.cashOutsComplete === true) rows.push(['Claimed so far', 'None yet', 'mint']);
    else rows.push(['Red flags', String(nFlags), nFlags ? 'red' : '']);
    if (ds && ds.L > 0.05) rows.push(['Dev bag', `${pctF(ds.L)} → ${pctF(ds.now)}${ds.sold ? ' (sold)' : ''}`, ds.sold ? 'red' : '']);
    else if (d.launch) rows.push(['Dev bought at launch', pctF(d.launch.devPct || 0)]);
    const pill = st && st.stamp ? st.stamp : rcp === 'holders' ? { t: 'Fees go to holders', tone: 'mint' } : rcp === 'traders' ? { t: 'Cashback to traders', tone: 'mint' } : null;
    const story = say.map(x => x.replace(/<[^>]+>/g, '')).join(' ').replace(/\s+/g, ' ').trim();
    return { series, down, peakText: usd(ath), claim, rows, pill, story };
  }
  const stampHTML = st => st ?`<span class="stamp ${st.tone}" role="note">${esc(st.t)}</span>` : '';
  // Each meter runs from 0 to twice its 'bad' line, so small holdings still show; the right end is labelled.
  function safetyCard(d, ws) {
    const sf = d.safety || {}, h = d.holders || {}, L = d.launch ? d.launch.devPct : null, tones = [];
    const meter = (k, v, warnAt, badAt, em, ghost) => {
      const tone = v >= badAt ? 'bad' : v >= warnAt ? 'warn' : 'ok', MAX = badAt * 2, x = n => Math.min(100, n / MAX * 100).toFixed(2); tones.push(tone);
      return `<div class="sx-m ${tone}"><div class="sx-mh"><span>${k}</span><b>${pctF(v)}</b></div>
        <div class="sx-tr" style="--w:${x(warnAt)}%;--b:${x(badAt)}%"><i class="sx-f" style="--v:${x(v)}%"></i>${ghost != null ? `<i class="sx-g" style="--v:${x(ghost)}%" title="${pctF(ghost)} at launch"></i>` : ''}</div>
        <div class="sx-mf">${em ? `<em>${ghost != null ? '<i class="sx-gk"></i>' : ''}${em}</em>` : '<em></em>'}<small>${MAX}%</small></div></div>`;
    };
    const ms = [];
    if (sf.devNowPct != null) {
      const now = sf.devNowPct, sold = L > 0.05 && now < L * 0.1, some = L > 0.05 && !sold && now < L * 0.9;
      ms.push(meter('Dev holds now', now, 3, 10, sold ? `Sold almost all of the <b>${pctF(L)}</b> bought at launch` : some ? `Down from <b>${pctF(L)}</b> at launch` : L > 0.05 ? `Still holding the ${pctF(L)} from launch` : 'Bought none in the launch', L > 0.05 && Math.abs(L - now) > 0.2 ? L : null));
    }
    if (h.top10Pct != null) ms.push(meter('Top 10 wallets', h.top10Pct, 30, 50, d.graduated ? '' : 'Includes the bonding curve'));
    if (h.snipersPct != null) ms.push(meter('Snipers', h.snipersPct, 3, 10, 'Bought in the first blocks'));
    if (h.bundlersPct != null) ms.push(meter('Bundlers', h.bundlersPct, 3, 10, 'Bought together with the dev'));
    const locks = [];
    const lock = (k, on, yes, no) => { tones.push(on ? 'bad' : 'ok'); locks.push(`<div class="sx-l ${on ? 'bad' : 'ok'}"><i>${LOCK(on)}</i><div><span>${k}</span><b>${on ? 'Active' : 'Revoked'}</b><em>${on ? yes : no}</em></div></div>`); };
    if (sf.mintAuth != null) lock('Mint authority', sf.mintAuth, 'More tokens can be made', 'No one can make more');
    if (sf.freezeAuth != null) lock('Freeze authority', sf.freezeAuth, 'Wallets can be frozen', 'No one can freeze wallets');
    const okN = tones.filter(t => t === 'ok').length, nRed = ws.filter(w => (sev[w.id] || 'amber') === 'red').length;
    const flags = ws.length ? `<ol class="sx-fl">${ws.map(w => { const v = sev[w.id] || 'amber'; return `<li class="${v}"><span class="sx-sev">${SEVN[v]}</span><p>${esc(w.text)}</p></li>`; }).join('')}</ol>` : '<p class="sx-clean">No red flags in the launch or the holders.</p>';
    return `<div class="card c-safe">
      <div class="sx-head"><h3>Safety checks</h3>${tones.length ? `<div class="sx-sum"><span class="sx-ticks">${tones.map(t => `<i class="${t}"></i>`).join('')}</span><b>${okN} of ${tones.length} checks clear</b>${nRed ? `<em class="sx-red">${nRed} high-risk flag${nRed > 1 ? 's' : ''}</em>` : ''}</div>` : ''}<span class="sx-live"><i></i>Live from Solana</span></div>
      <div class="sx-body"><div class="sx-ms">${ms.join('')}</div>${locks.length ? `<div class="sx-ls">${locks.join('')}</div>` : ''}</div>
      <div class="sx-fh"><h4>Red flags</h4><span class="count">${ws.length}</span></div>${flags}</div>`;
  }
  function renderCoin(d) {
    const e = d.earnings || {};
    const rcp = e.note === 'no-fee' ? 'none' : d.recipient;
    const split = d.feeReceiver && d.launcher && d.feeReceiver !== d.launcher && rcp === 'dev';
    const s = d.socials || {};
    const links = [
      s.x && safeUrl(s.x) && `<a class="btn" href="${esc(safeUrl(s.x))}" target="_blank" rel="noopener">X</a>`,
      s.telegram && safeUrl(s.telegram) && `<a class="btn" href="${esc(safeUrl(s.telegram))}" target="_blank" rel="noopener">Telegram</a>`,
      s.website && safeUrl(s.website) && `<a class="btn" href="${esc(safeUrl(s.website))}" target="_blank" rel="noopener">Website</a>`,
      `<a class="btn" href="https://pump.fun/coin/${esc(d.mint)}" target="_blank" rel="noopener">pump.fun</a>`,
      `<a class="btn" href="https://dexscreener.com/solana/${esc(d.mint)}" target="_blank" rel="noopener">Dexscreener</a>`,
      `<a class="btn" href="https://x.com/search?q=${esc(d.mint)}&f=live" target="_blank" rel="noopener" title="See who is posting this coin on X">Search on X</a>`,
      `<button type="button" class="btn" data-copy="${esc(d.mint)}">Copy CA</button>`,
    ].filter(Boolean).join('');
    const linksAll = watchBtn(d) + links;
    const tags = [d.launchedAt ? `<span class="tag">Launched ${dayY(d.launchedAt)}</span>` : '', `<span class="tag ${d.graduated ? 'mint' : ''}">${d.graduated ? 'Graduated' : 'On the bonding curve'}</span>`, devState(d) && devState(d).sold ? '<span class="tag red">Dev sold</span>' : ''].join('');

    // KPI
    let label, value, usdLine = '', say = [], cls = '';
    if (rcp === 'none') { label = 'Earned by the dev from this coin'; value = '0 SOL'; cls = 'dim'; say.push('It launched before pump.fun paid creators a fee on trades.'); }
    else if (rcp === 'holders') { label = 'Paid to holders, not the dev'; value = `${solFmt(e.thisCoinSol, 2)} SOL`; usdLine = usd(e.thisCoinUsd); cls = 'sky'; say.push('This coin pays its trading fees to holders. The dev gets none of them.'); }
    else if (rcp === 'traders') { label = 'Given back to traders as cashback'; value = `${solFmt(e.thisCoinSol, 2)} SOL`; usdLine = usd(e.thisCoinUsd); cls = 'sky'; say.push('This coin returns its trading fees to traders. The dev gets none of them.'); }
    else if (rcp === 'shared-unknown') { label = 'Earned by the dev from this coin'; value = 'Split'; cls = 'dim'; say.push(`The fees go to a fee-sharing setup paying ${d.shareholders.length} wallet${d.shareholders.length > 1 ? 's' : ''}. pump.fun doesn't publish that split per coin yet, so we won't guess.`); }
    else {
      label = rcp === 'shared' ? `Earned by the dev's ${d.shares.length} fee wallets from this coin` : 'Earned by the dev from this coin';
      value = `${solFmt(e.thisCoinSol, 2)} SOL`; usdLine = usd(e.thisCoinUsd);
      if (split) say.push(d.receiverKind === 'feeshare' ? 'The fees go to a <strong>pump.fun fee-sharing account</strong>, not to the wallet that launched it.' : 'The fees go to a <strong>different wallet</strong> than the one that launched it.');
      if (e.allCoinsSol > e.thisCoinSol * 1.05) say.push(`That fee wallet has made <strong>${solFmt(e.allCoinsSol, 0)} SOL</strong> across all its coins.`);
      const st0 = story(d); if (st0 && st0.line) say.push(st0.line);
      if (!say.length) say.push(`From ${(e.daily || []).length} day${(e.daily || []).length === 1 ? '' : 's'} of trading fees.`);
    }
    if (e.otherToken && rcp !== 'none') say.push('These fees were paid out in another token, shown at their value in SOL today.');
    const st = story(d), wsAll = [...(st ? st.flags : []), ...(d.warnings || [])];
    const cpts = (d.chart || []).filter(b => b.c > 0).map(b => b.c * 1e9); if (cpts.length && d.market.mcapUsd > 0) cpts.push(d.market.mcapUsd);
    const nFlags = wsAll.filter(w => (sev[w.id] || 'amber') !== 'sky').length;
    share = { stamp: st && st.stamp, title: d.name, sub: `$${d.symbol} · ${short(d.mint)}`, image: imgUrl(d.mint), label, value, usd: usdLine ? `≈ ${usdLine}` : '', color: cls === 'sky' ? '#8cc8ff' : cls === 'dim' ? '#f4f5fa' : '#5ef0b0', file: d.symbol,
      chart: cpts, mcapText: usd(d.market.mcapUsd), peakText: usd(Math.max(...cpts, 0)),
      chips: [['Market cap', usd(d.market.mcapUsd)], ['Peak', usd(d.market.athMcapUsd)], (ds => ds ? ['Dev holds', pctF(ds.now) + (ds.sold ? ' (sold)' : ''), ds.sold ? 'red' : ''] : ['Holders', d.holders && d.holders.total ? d.holders.total.toLocaleString('en-US') : '?'])(devState(d)), ['Red flags', String(nFlags), nFlags ? 'red' : '']] };
    Object.assign(share, cardData(d, rcp, say, st, nFlags));
    const xText = rcp === 'dev' || rcp === 'shared' ? `The dev of $${d.symbol} made ${solFmt(e.thisCoinSol, 2)} SOL (${usd(e.thisCoinUsd)}) in creator fees from this coin.` : rcp === 'holders' ? `$${d.symbol} pays its fees to holders, not the dev.` : `What did the dev of $${d.symbol} make?`;
    const dsx = devState(d), xFull = st && st.x.length && (rcp === 'dev' || rcp === 'shared')
      ? `The dev of $${d.symbol} made ${solFmt(e.thisCoinSol, 2)} SOL (${usd(e.thisCoinUsd)}) in creator fees, ${st.x.length > 1 ? st.x.slice(0, -1).join(', ') + ' and ' + st.x[st.x.length - 1] : st.x[0]}.${st.down && !st.crash ? ` The coin is ${st.down}% below its peak.` : ''}`
      : xText + (dsx && dsx.sold ? ` The dev bought ${pctF(dsx.L)} at launch and now holds ${pctF(dsx.now)}.` : '');
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(xFull)}&url=${encodeURIComponent(location.origin + linkFor(d.mint))}`;
    share.post = xFull; share.link = shortLink(d.mint); share.text = `${xFull}\n\n${share.link}`; prepCard();

    // Flags
    const ws = wsAll;
    const flags = ws.length ? `<ul class="flags">${ws.map(w => `<li class="flag ${sev[w.id] || 'amber'}">${esc(w.text)}</li>`).join('')}</ul>` : `<div class="clean">No red flags found in the launch or holders.</div>`;
    const h = d.holders || {};
    const mc = d.market.mcapUsd || 0, ath = Math.max(d.market.athMcapUsd || 0, mc), offF = ath > 0 ? 1 - mc / ath : 0, off = offF >= 0.99 ? (Math.floor(offF * 1000) / 10).toFixed(1) : Math.round(offF * 100);
    const pk = ath > 0 ? `<div class="stat peakbar"><div class="pb-top"><span>Market cap</span><b>${usd(mc)}</b></div><div class="pb-track" role="img" aria-label="Market cap is ${off}% below its peak"><i style="width:${Math.max(1.5, mc / ath * 100).toFixed(1)}%"></i></div><div class="pb-foot"><span>${off <= 2 ? 'At its peak right now' : `${off}% below its peak`}</span><span>Peak ${usd(ath)}</span></div></div>` : `<div class="stat"><b>${usd(mc)}</b><span>Market cap</span></div>`;
    const stats = `<div class="stats">${pk}<div class="stat"><b>${h.total ? h.total.toLocaleString('en-US') : '?'}</b><span>Holders</span></div></div>`;

    // Money flow
    const sl = d.scorecard?.launcher, sr = d.scorecard?.feeReceiver;
    const cashIn = (d.cashOuts || []).filter(c => d.launchedAt && c.t >= Date.parse(d.launchedAt));
    const walletV = a => `<a href="${linkFor(a)}" data-ca="${esc(a)}" title="See everything this wallet launched">${short(a)}</a>`;
    const ICO = { wallet: '<svg viewBox="0 0 24 24"><path d="M4 7h16v12H4zM4 7l2-3h12l2 3M15 13h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      fee: '<svg viewBox="0 0 24 24"><path d="M3 7h15a3 3 0 0 1 3 3v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 7l12-3v3M17 13h1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
      out: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M16 6.5a3 3 0 0 1 0 5.6M18 14.8c1.4.6 2.3 2 2.6 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' };
    const node = (ico, k, v, em, hot) => `<div class="mf-node${hot ? ' hot' : ''}">${ico}<div><small>${k}</small><b>${v}</b>${em ? `<em>${em}</em>` : ''}</div></div>`;
    const link = (label, hot) => `<div class="mf-link${hot ? ' hot' : ''}"><i></i><span>${label}</span></div>`;
    const ic = k => `<span class="mf-ico">${ICO[k]}</span>`;
    const parts = [];
    if (d.launcher) parts.push(node(ic('wallet'), 'Launch wallet', walletV(d.launcher), sl ? `${sl.countIsMinimum ? 'at least ' : ''}${sl.launched.toLocaleString('en-US')} coin${sl.launched === 1 ? '' : 's'}${d.launch && d.launch.devPct > 0 ? `, bought ${d.launch.devPct.toFixed(1)}% at launch` : ''}` : ''), link('launched'));
    parts.push(node(img(d.mint), 'The coin', esc(d.name), `${usd(d.market.athMcapUsd)} peak`));
    if (rcp === 'holders' || rcp === 'traders') parts.push(link('fees', true), node(ic('people'), rcp === 'holders' ? 'Holder rewards' : 'Cashback to traders', `${solFmt(e.thisCoinSol, 2)} SOL`, 'not the dev', true));
    else if (rcp === 'none') parts.push(link('fees'), node(ic('fee'), 'Creator fee', 'None', 'launched before creator fees'));
    else if (rcp === 'shared-unknown' || rcp === 'shared') { const sh = d.shares || d.shareholders; parts.push(link('fees', true), node(ic('people'), 'Fee sharing', `${sh.length} wallet${sh.length > 1 ? 's' : ''}`, sh.slice(0, 2).map(x => `${short(x.wallet)} ${x.pct}%`).join(' · '), true)); }
    else if (d.feeReceiver) {
      parts.push(link(`${solFmt(e.thisCoinSol, e.thisCoinSol >= 100 ? 0 : 1)} SOL`, true), node(ic('fee'), split ? 'Separate fee wallet' : 'Fee wallet (the launcher)', walletV(d.feeReceiver), `${solFmt(e.allCoinsSol, 1)} SOL from all its coins`, true));
      if (cashIn.length) parts.push(link('cashed out'), node(ic('out'), 'Cash-outs since launch', `${cashIn.length} time${cashIn.length > 1 ? 's' : ''}`, `${solFmt(cashIn.reduce((a, c) => a + c.sol, 0), 1)} SOL out (all its coins)`));
    }
    const flow = `<div class="card c-flow"><h3>Where the money goes</h3><div class="mflow">${parts.join('')}</div>
      ${d.launch ? `<p class="note">${d.launch.bundledWallets ? `${d.launch.bundledWallets} other wallet${d.launch.bundledWallets > 1 ? 's' : ''} bought ${d.launch.bundledPct.toFixed(1)}% in the launch transaction. ` : ''}<a href="https://solscan.io/tx/${esc(d.launch.tx)}" target="_blank" rel="noopener">See the launch transaction</a></p>` : ''}</div>`;

    // More coins
    const list = (d.devHistory?.launcher?.coins || []).filter(c => c.mint !== d.mint).sort((a, b) => (b.created || 0) - (a.created || 0));
    const coins = list.length ? `<div class="card c-coins"><h3>More from this launch wallet <span class="count">${list.length}</span></h3><div class="tiles">${list.map((c, i) => `<a class="ctile" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= LIM ? ' hidden' : ''}>${img(c.mint)}<span class="g"><span class="nm">${esc(c.name)}</span><span class="meta">peak ${usd(c.athMcapUsd)}<span class="age"> · ${c.created ? ago(c.created) : ''}</span></span></span></a>`).join('')}</div>${list.length > LIM ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</div>` : '';

    // Layout (rows that always fill the width): header / earnings strip / big chart / flags grid / fees + track record / flow / coins
    const days = rcp === 'dev' ? barsHTML(e.daily) : '';
    const tr = track(sl, d.devHistory?.launcher?.coins, d.mint);
    const pair = (days ? `<div class="card c-days"><h3>Fees per day</h3>${days}</div>` : '') + (tr ? `<div class="card c-track">${tr}</div>` : '');
    const pairCls = days && tr ? 'two' : 'one';
    out.innerHTML = `<div class="dash dash2">
      <div class="card c-head">${img(d.mint, 'ci')}<div><div class="c-title">${esc(d.name)}<span class="sym">$${esc(d.symbol)}</span></div><div class="c-tags">${tags}</div></div><div class="c-links">${linksAll}</div></div>
      <div class="card c-earn2">
        <div class="ce-main"><div class="ce-top"><div class="label">${label}</div>${stampHTML(st && st.stamp)}</div><div class="kpi"><b class="${cls}">${value}</b>${usdLine ? `<span>≈ ${usdLine}</span>` : ''}</div><p class="say">${say.join(' ')}</p>
          <div class="actions"><button type="button" class="btn primary" data-post>${X_ICO}Post on X</button><button type="button" class="btn" data-save>Save image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
        ${stats}
      </div>
      <div class="card c-chart"><div class="ch-head"><h3>Market cap</h3>${cashIn.length && rcp === 'dev' ? '<div class="legend"><span><i></i>Fee wallet cashed out (can include its other coins)</span></div>' : ''}</div><div id="chart" role="img" aria-label="Market cap chart for ${esc(d.name)}"></div>${d.market.burnedPct ? `<p class="note ch-note">${d.market.burnedPct}% of the supply was burned, so the chart uses today's supply. pump.fun's peak (${usd(d.market.athMcapUsd)}) uses the full 1B supply.</p>` : ''}</div>
      ${safetyCard(d, ws)}
      ${pair ? `<div class="pair ${pairCls}">${pair}</div>` : ''}
      ${flow}${coins}</div>`;
    out.hidden = false;
    document.title = `${d.name}: ${rcp === 'dev' ? `dev made ${solFmt(e.thisCoinSol, 2)} SOL` : 'who gets the fees'} · DevBag`;
    drawChart(d, rcp === 'dev' ? cashIn : []);
  }

  function renderWallet(d) {
    const e = d.earnings, sc = d.scorecard, coins = (d.coins && d.coins.coins) || [], top = d.topEarners || [];
    const listed = top.reduce((a, c) => a + c.earnedSol, 0), rest = Math.max(0, e.allCoinsSol - listed);
    const say = [];
    if (sc) say.push(`It launched <strong>${sc.countIsMinimum ? 'at least ' : ''}${sc.launched.toLocaleString('en-US')}</strong> coin${sc.launched === 1 ? '' : 's'}${sc.sampled === sc.launched ? ` in ${sc.spanDays} day${sc.spanDays > 1 ? 's' : ''}` : ''}.`);
    if (rest > e.allCoinsSol * 0.5 && e.allCoinsSol > 1) say.push(`Most of it (<strong>${solFmt(rest, 1)} SOL</strong>) came from coins another wallet launched and pointed the fees here.`);
    if (d.cashOuts.length) say.push(`It cashed out ${d.cashOuts.length}${d.cashOuts.length >= 50 ? '+' : ''} time${d.cashOuts.length > 1 ? 's' : ''}.`);
    share = { title: `Dev wallet ${short(d.wallet)}`, sub: sc ? `${sc.launched} coins launched` : 'pump.fun creator', label: 'Earned in creator fees, all coins', value: `${solFmt(e.allCoinsSol, 2)} SOL`, usd: `≈ ${usd(e.allCoinsUsd)}`, file: d.wallet.slice(0, 6) };
    const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(`This dev wallet made ${solFmt(e.allCoinsSol, 1)} SOL (${usd(e.allCoinsUsd)}) in pump.fun creator fees${sc ? ` across ${sc.launched} coins` : ''}.`)}&url=${encodeURIComponent(location.origin + linkFor(d.wallet))}`;
    share.chips = sc ? [['Coins launched', sc.launched.toLocaleString('en-US')], ['Graduated', `${sc.graduated}/${sc.sampled}`], ['Best peak', usd(sc.bestAthUsd)]] : []; share.post = `This dev wallet made ${solFmt(e.allCoinsSol, 1)} SOL (${usd(e.allCoinsUsd)}) in pump.fun creator fees${sc ? ` across ${sc.launched.toLocaleString('en-US')} coins` : ''}.`; share.link = location.origin + linkFor(d.wallet); share.text = `${share.post}\n\n${share.link}`; prepCard();
    const maxE = Math.max(0.0001, ...top.map(c => c.earnedSol), rest);
    const rows = top.slice(0, 6).map(c => [c.name, c.earnedSol, c.mint]).concat(rest >= 0.01 ? [['Coins it didn\'t launch', rest, null]] : []);
    const flags = sc ? [sc.launched >= 10 ? { c: 'amber', t: `Serial launcher: ${sc.launched.toLocaleString('en-US')} coins${sc.sampled === sc.launched ? ` in ${sc.spanDays} days` : ''}.` } : null, sc.underTenK ? { c: 'amber', t: `${sc.underTenK} of the last ${sc.sampled} coins never passed $10k.` } : null, sc.graduated ? { c: 'sky', t: `${sc.graduated} of the last ${sc.sampled} graduated.` } : null].filter(Boolean) : [];
    const list = coins.slice().sort((a, b) => (b.created || 0) - (a.created || 0));
    const earned = Object.fromEntries(top.map(c => [c.mint, c.earnedSol]));
    const hue = [...d.wallet].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
    const avatar = `<span class="ci wav" style="--h1:${hue};--h2:${(hue + 70) % 360}" aria-hidden="true"></span>`;
    const tiles = [sc && ['Coins launched', `${sc.countIsMinimum ? 'at least ' : ''}${sc.launched.toLocaleString('en-US')}`], sc && ['Graduated', `${sc.graduated} of ${sc.sampled}`], sc && ['Best peak', usd(sc.bestAthUsd)],
      ['Not cashed out yet', e.unclaimedUsd > 1 ? usd(e.unclaimedUsd) : '$0'], d.cashOuts.length && ['Cash-outs', `${d.cashOuts.length}${d.cashOuts.length >= 50 ? '+' : ''}`]].filter(Boolean).slice(0, 4);
    out.innerHTML = `<div class="dash dash2">
      <div class="card c-head">${avatar}<div><div class="c-title">Dev wallet<span class="sym">${short(d.wallet)}</span></div><div class="c-tags"><span class="tag">pump.fun creator</span>${e.unclaimedUsd > 1 ? `<span class="tag mint">${usd(e.unclaimedUsd)} not cashed out yet</span>` : ''}</div></div>
        <div class="c-links"><button type="button" class="btn" data-copy="${esc(d.wallet)}">Copy address</button><a class="btn" href="${solscan(d.wallet)}" target="_blank" rel="noopener">Solscan</a></div></div>
      <div class="card c-earn2">
        <div class="ce-main"><div class="label">Earned in creator fees, all coins</div><div class="kpi"><b>${solFmt(e.allCoinsSol, 2)} SOL</b><span>≈ ${usd(e.allCoinsUsd)}</span></div><p class="say">${say.join(' ')}</p>
          <div class="actions"><button type="button" class="btn primary" data-post>${X_ICO}Post on X</button><button type="button" class="btn" data-save>Save image</button><button type="button" class="btn" data-share>Copy link</button></div></div>
        <div class="stats">${tiles.map(([k, v]) => `<div class="stat"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
      </div>
      ${rows.length ? `<div class="card c-src"><h3>Where the fees came from</h3><div class="erows">${rows.map(([n, v, m]) => `${m ? `<a class="er" href="${linkFor(m)}" data-ca="${esc(m)}">${img(m, 'av')}` : `<div class="er"><span class="ph av"></span>`}<span class="er-n">${esc(n)}</span><i><b style="width:${Math.max(1.5, (v / maxE) * 100).toFixed(1)}%"></b></i><em>${solFmt(v)} SOL</em>${m ? '</a>' : '</div>'}`).join('')}</div></div>` : ''}
      ${flags.length ? `<div class="card c-flags2"><h3>Track record</h3><ul class="flags fgrid">${flags.map(f => `<li class="flag ${f.c}">${esc(f.t)}</li>`).join('')}</ul></div>` : ''}
      ${list.length ? `<div class="card c-coins"><h3>Coins this wallet launched <span class="count">${list.length}</span></h3><div class="tiles">${list.map((c, i) => `<a class="ctile" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"${i >= LIM ? ' hidden' : ''}>${img(c.mint)}<span class="g"><span class="nm">${esc(c.name)}</span><span class="meta${earned[c.mint] >= 0.1 ? ' pos' : ''}">${earned[c.mint] ? `${solFmt(earned[c.mint])} SOL earned` : `peak ${usd(c.athMcapUsd)}`}</span></span></a>`).join('')}</div>${list.length > LIM ? `<button type="button" class="btn more" data-more>Show all ${list.length}</button>` : ''}</div>` : ''}
    </div>`;
    share.bars = rows.slice(0, 5).map(([n, v]) => [n, v]); share.story = say.map(x => x.replace(/<[^>]+>/g, '')).join(' ');
    out.hidden = false;
    document.title = `Dev wallet ${short(d.wallet)}: made ${solFmt(e.allCoinsSol, 1)} SOL · DevBag`;
  }

  function drawChart(d, cashIn) {
    const el = document.getElementById('chart');
    if (chart) { chart.remove(); chart = null; }
    const bars = (d.chart || []).filter(b => b.c > 0);
    if (!bars.length || !window.LightweightCharts) { el.outerHTML = '<p class="note">No chart data for this coin yet.</p>'; return; }
    chart = LightweightCharts.createChart(el, {
      autoSize: true,
      layout: { background: { color: 'transparent' }, textColor: 'rgb(150,156,176)', fontFamily: 'JetBrains Mono, monospace', attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: 'rgba(255,255,255,0.05)' } },
      rightPriceScale: { borderVisible: false, mode: LightweightCharts.PriceScaleMode.Logarithmic, scaleMargins: { top: 0.1, bottom: 0.06 } },
      timeScale: { borderVisible: false, timeVisible: true },
      crosshair: { vertLine: { labelBackgroundColor: '#262a3a' }, horzLine: { labelBackgroundColor: '#262a3a' } },
      handleScroll: false, handleScale: false,
    });
    const series = chart.addAreaSeries({ lineColor: 'rgb(94, 240, 176)', topColor: 'rgba(94, 240, 176, 0.25)', bottomColor: 'rgba(94, 240, 176, 0)', lineWidth: 2, priceFormat: { type: 'custom', formatter: v => usd(v), minMove: 1 } });
    // Hourly closes, then one last point at "now" with pump.fun's live market cap (the hourly close can be up to an hour old)
    const pts = bars.map(b => ({ time: Math.floor(b.t / 1000), value: b.c * 1e9 }));
    // the real peak is an intraday high: draw that one candle at its high so the line reaches the true top
    let hi = 0; bars.forEach((b, i) => { if ((b.h || 0) > (bars[hi].h || 0)) hi = i; });
    if (bars[hi].h > bars[hi].c) pts[hi].value = bars[hi].h * 1e9;
    const nowS = Math.floor(Date.now() / 1000);
    if (d.market && d.market.mcapUsd > 0 && nowS > pts[pts.length - 1].time + 60) pts.push({ time: nowS, value: d.market.mcapUsd });
    series.setData(pts);
    // Cash-out dots sit ON the line: each snaps to the nearest real point (markers can only sit on existing points)
    const first = bars[0].t, last = Date.now(), seen = new Set();
    const nearest = ms => { const s = ms / 1000; let best = pts[0].time, dist = Infinity; for (const p of pts) { const dd = Math.abs(p.time - s); if (dd < dist) { dist = dd; best = p.time; } } return best; };
    const markers = cashIn.filter(c => c.t >= first && c.t <= last).map(c => ({ time: nearest(c.t), position: 'inBar', color: 'rgb(240, 196, 110)', shape: 'circle', size: 1 }))
      .filter(m => !seen.has(m.time) && seen.add(m.time)).sort((a, b) => a.time - b.time);
    let top = pts[0]; for (const p of pts) if (p.value > top.value) top = p;
    if (pts.length > 8 && top !== pts[pts.length - 1]) markers.push({ time: top.time, position: 'aboveBar', color: 'rgb(200, 205, 222)', shape: 'arrowDown', size: 0.6, text: 'Peak' });
    markers.sort((a, b) => a.time - b.time);
    if (markers.length) series.setMarkers(markers);
    chart.timeScale().fitContent();
  }

  // ---------- trending: top 3 earners as cards, the rest as a slim list ----------
  const toWho = { dev: 'to the dev', holders: 'to holders', shared: 'fee split', traders: 'to traders', other: 'not pump.fun' };
  async function loadTrending() {
    try {
      const { data } = await getJSON('/api/trending');
      const t = (data.coins || []).filter(c => c.recipient !== 'other');
      if (!t.length) { $('#trend-note').textContent = "pump.fun's trending board didn't load. Refresh in a minute."; return; }
      $('#trend-note').textContent = `Live from pump.fun · updated ${new Date(data.asOf).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
      const paid = t.filter(c => c.recipient === 'dev' && c.feeSol > 0).sort((a, b) => b.feeSol - a.feeSol)[0];
      if (paid) $('#pill-text').textContent = `Right now: ${paid.name}'s dev has made ${solFmt(paid.feeSol, 0)} SOL`;
      const tk = t.filter(c => c.feeSol > 0 && (c.recipient === 'dev' || c.recipient === 'holders')).map(c => `<a class="tk" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}">${img(c.mint, 'av')}${esc(c.name)} <span>${c.recipient === 'dev' ? 'dev made' : 'holders got'}</span> <b class="${c.recipient === 'dev' ? '' : 'hold'}">${solFmt(c.feeSol, 0)} SOL</b></a>`).join('');
      if (tk) { $('#tk-track').innerHTML = tk + tk; $('#ticker').hidden = false; }
      livePreview(t);
      const ranked = t.slice().sort((a, b) => b.feeSol - a.feeSol);
      const valOf = c => c.recipient === 'shared' && !c.feeSol ? 'Split' : `${solFmt(c.feeSol, c.feeSol >= 100 ? 0 : 1)} SOL`;
      const cls = c => c.feeSol > 0 ? (c.recipient === 'holders' ? 'hold' : '') : 'dim';
      $('#podium').innerHTML = ranked.slice(0, 3).map((c, i) => `<a class="pcard" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}" style="--art:url('${imgUrl(esc(c.mint))}')">
          <span class="pc-rank">#${i + 1}</span>
          <div class="pc-top">${img(c.mint)}<div><div class="pc-name">${esc(c.name)}</div><div class="pc-sub">${usd(c.mcapUsd)} mcap<span class="pc-age">${c.created ? ` · ${ago(c.created)} old` : ''}</span></div></div></div>
          <div class="pc-val"><span>${c.recipient === 'dev' ? 'Dev made' : c.recipient === 'holders' ? 'Holders got' : 'Fees'}</span><b class="${cls(c)}">${valOf(c)}</b></div></a>`).join('');
      $('#board').innerHTML = ranked.slice(3).map((c, i) => `<a class="brow" href="${linkFor(c.mint)}" data-ca="${esc(c.mint)}"><span class="rank">${i + 4}</span>
          <span class="cc">${img(c.mint, 'av')}<span class="nm">${esc(c.name)}</span></span>
          <span class="val ${c.feeSol > 0 ? 'c-' + c.recipient : 'c-zero'}">${valOf(c)}<small class="c-${c.recipient}">${toWho[c.recipient] || ''}</small></span></a>`).join('');
      $('#board').hidden = ranked.length <= 3;
    } catch { $('#trend-note').textContent = "Couldn't load the trending board."; }
  }

  // ---------- recount ledger: a real sample of PumpMeme trades (pump.fun trade tape, Dec 1 2026) ----------
  const LEDGER = [["26hZ…tFsf","sell","0.048"],["amWz…sksi","sell","1.598"],["2LqW…zpuH","sell","0.308"],["4zku…GcCk","buy","0.197"],["2eae…HrVA","sell","0.174"],["4FVa…RWA9","sell","0.293"],["5jeT…zv5x","sell","0.888"],["FeQa…4Z3M","buy","0.900"],["QW33…waM9","buy","0.296"],["2DeT…XJLC","buy","1.681"],["3i9b…Z3GL","buy","0.099"],["3H4J…rRtE","buy","0.049"],["3RD4…ELPV","buy","0.151"],["2FBj…VntG","sell","0.126"],["3wEy…FmAK","sell","0.075"],["diLw…7oBs","sell","0.070"],["4DwC…dkNS","buy","0.102"],["45mR…GgLg","buy","0.102"]];
  const lg = $('#lg-track');
  if (lg) { const rows = LEDGER.map(([tx, side, sol]) => `<div class="lg-row"><span>${tx}</span><span class="${side === 'buy' ? 'c-dev' : 'c-shared'}">${side}</span><span>${sol} SOL</span></div>`).join(''); lg.innerHTML = rows + rows; }

  // ---------- live loops: tiles animate only while on screen; numbers count up when they appear ----------
  const countUp = el => { const to = +el.dataset.count, dec = el.dataset.dec ? +el.dataset.dec : (String(el.dataset.count).split('.')[1] || '').length, t0 = performance.now(), dur = 1400;
    const step = t => { const k = Math.min(1, (t - t0) / dur), v = to * (1 - Math.pow(1 - k, 3)); el.textContent = v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { e.target.classList.toggle('in', e.isIntersecting); if (e.isIntersecting && !e.target.dataset.counted) { e.target.dataset.counted = 1; e.target.querySelectorAll('[data-count]').forEach(countUp); } }), { threshold: 0.25 });
    document.querySelectorAll('.tile, .verify').forEach(el => io.observe(el));
  } else document.querySelectorAll('.tile').forEach(el => el.classList.add('in'));

  fetch(API + '/api/explore?limit=10').then(r => r.json()).then(d => { const n = d && d.stats && d.stats.n; if (n) $('#cap-n').textContent = n.toLocaleString('en-US'); }).catch(() => {});
  addEventListener('scroll', () => $('#nav').classList.toggle('scrolled', scrollY > 8), { passive: true });

  // ---------- hero live preview: a real result card for today's top-earning trending devs, cycling ----------
  let lpTimer = null, lpStarted = false;
  // fast path: one cached request returns the whole card set, so the hero fills in as soon as the page loads
  const lpSnap = getJSON('/api/preview').then(({ data }) => {
    const cs = (data && data.coins) || [];
    if (!cs.length) return false;
    showLp(cs[0], 0, cs.length); cycleLp(cs); return true;
  }).catch(() => false);
  async function livePreview(trend) {
    if (lpStarted) return; lpStarted = true;
    if (await lpSnap) return;
    const picks = trend.filter(c => c.recipient === 'dev' && c.feeSol > 1).sort((a, b) => b.feeSol - a.feeSol).slice(0, 3);
    if (!picks.length) { $('#stage').hidden = true; return; }
    // fallback only (the snapshot failed): all lookups at once, show whichever lands first
    const data = [];
    await Promise.all(picks.map(c => getJSON(`/api/lookup?ca=${c.mint}`).then(({ data: d }) => { if (d && d.kind === 'coin' && !d.error) { data.push(d); if (data.length === 1) showLp(d, 0, picks.length); } }).catch(() => {})));
    cycleLp(data);
  }
  function cycleLp(data) {
    if (data.length < 2) return; let i = 0;
    lpTimer = setInterval(() => { if (document.hidden || document.body.classList.contains('has-result')) return; i = (i + 1) % data.length; showLp(data[i], i, data.length); }, 7000);
  }
  function sparkSVG(d) {
    const bars = (d.chart || []).filter(b => b.c > 0); if (bars.length < 2) return '';
    const W = 600, H = 200, P = 8, lv = v => Math.log10(Math.max(v, 1)), vs = bars.map(b => lv(b.c * 1e9));
    const mn = Math.min(...vs), mx = Math.max(...vs) + 0.05, n = bars.length - 1;
    const xy = (i, v) => [P + i / n * (W - 2 * P), P + (1 - (v - mn) / ((mx - mn) || 1)) * (H - 2 * P)];
    const pts = vs.map((v, i) => xy(i, v));
    let path = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2; path += ` C${cx.toFixed(1)} ${y0.toFixed(1)} ${cx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`; }
    const L = d.launchedAt ? Date.parse(d.launchedAt) : 0, t0 = bars[0].t, t1 = bars[n].t;
    const dots = (d.cashOuts || []).filter(c => c.t >= Math.max(L, t0) && c.t <= t1 && c.sol >= 0.5).slice(0, 6).map(c => { let k = 0; while (k < n && bars[k + 1].t <= c.t) k++; return pts[k]; });
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="lpa" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5ef0b0" stop-opacity=".28"/><stop offset="1" stop-color="#5ef0b0" stop-opacity="0"/></linearGradient></defs>
      <path d="${path} L${W - P} ${H} L${P} ${H} Z" fill="url(#lpa)"/><path class="lp-line" d="${path}" fill="none" stroke="#5ef0b0" stroke-width="2.5" vector-effect="non-scaling-stroke" pathLength="1"/>
      ${dots.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" fill="#f2c46b" stroke="#0d0f17" stroke-width="2" vector-effect="non-scaling-stroke"/>`).join('')}</svg>`;
  }
  const sevL = { exit: 'red', crashclaim: 'amber', devbuy: 'red', bundle: 'red', bundlers: 'red', serial: 'amber', devbag: 'amber', top10: 'amber', split: 'sky', mode: 'sky', shared: 'amber' };
  function showLp(d, i, n) {
    const e = d.earnings || {}, st = story(d), ws = [...(st ? st.flags : []), ...(d.warnings || [])].slice(0, 2);
    const html = `<div class="lp-in">
      <div class="lp-head">${img(d.mint, 'lp-img')}<div class="lp-t"><b>${esc(d.name)}</b><span>$${esc(d.symbol)} · ${usd(d.market.mcapUsd)} mcap</span></div><span class="lp-live"><i></i>Trending #${i + 1} right now</span></div>
      <div class="lp-body">
        <div class="lp-left">
          <div class="lp-kpi">${stampHTML(st && st.stamp)}<span>Earned by the dev from this coin</span><b>${solFmt(e.thisCoinSol, 2)} <small>SOL</small></b><em>≈ ${usd(e.thisCoinUsd)}</em></div>
          <ul class="lp-flags">${ws.length ? ws.map(w => `<li class="flag ${sevL[w.id] || 'amber'}">${esc(w.text)}</li>`).join('') : '<li class="clean">No red flags in the launch or holders.</li>'}</ul>
        </div>
        <div class="lp-chart"><div class="lp-ch-h"><span>Market cap</span><b>${usd(d.market.mcapUsd)}</b></div>${sparkSVG(d)}<div class="lp-legend"><i></i>dev cashed out</div></div>
      </div>
      <div class="lp-foot"><span>${Array.from({ length: n }, (_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><a href="${linkFor(d.mint)}" data-ca="${esc(d.mint)}">Open the full check →</a></div>
    </div>`;
    const lp = $('#lp'), old = lp.firstElementChild;
    if (old && old.classList.contains('lp-in')) { old.classList.add('out'); setTimeout(() => { lp.innerHTML = html; }, 280); } else lp.innerHTML = html;
  }

  // ---------- boot ----------
  showRecent(); showWatch();
  loadTrending();
  setInterval(() => { if (!document.hidden && !document.body.classList.contains('has-result')) loadTrending(); }, 120000);
  hitlog('view');
  const shortC = new URLSearchParams(location.search).get('c');
  if (shortC) hitlog('short');
  if (shortC && !new URLSearchParams(location.search).get('ca')) {
    getJSON(`/api/resolve?p=${encodeURIComponent(shortC)}`).then(({ data }) => { if (data && data.mint) { history.replaceState(null, '', linkFor(data.mint)); input.value = data.mint; run(data.mint, true); } else setError("That short link didn't match a coin. Paste the coin address instead."); }).catch(() => {});
  }
  const initial = new URLSearchParams(location.search).get('ca');
  if (initial) { input.value = initial; run(initial, true); }
})();
