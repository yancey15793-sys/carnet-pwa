// Carnet — retour par balayage depuis le bord gauche (écrans tactiles).
// Registre partagé : chaque page déclare { level, can, back, veto?, busy?, label?, host? }.
// Au toucher, l'entrée active de plus haut niveau prend le geste (à égalité : la dernière inscrite).
(function () {
  if (window.CarnetSwipe) return;
  const W = window, list = [], RM = () => W.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let g = null, ui = null, seq = 0;
  const pick = () => { let b = null; for (const e of list) { let ok = false; try { ok = !!e.can(); } catch (x) {} if (ok && (!b || e.level > b.level || (e.level === b.level && e.n > b.n))) b = e; } return b; };
  const hostOf = (e) => (e && e.host && e.host()) || document.querySelector('[style*="--ink"]') || document.body;
  const scrollsBack = (t) => { for (let el = t; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
    if (el.hasAttribute('data-noswipe')) return true;
    if (el.scrollLeft > 0 && el.scrollWidth > el.clientWidth + 2) { const o = getComputedStyle(el).overflowX; if (o === 'auto' || o === 'scroll') return true; } } return false; };
  const css = (el, s) => Object.assign(el.style, s);
  function build(host) {
    if (ui && ui.chip.isConnected && ui.host === host) return ui;
    if (ui) { ui.blob.remove(); ui.chip.remove(); }
    const blob = document.createElement('div'), chip = document.createElement('div'), ic = document.createElement('i'), lab = document.createElement('span');
    [blob, chip].forEach(d => d.setAttribute('aria-hidden', 'true'));
    css(blob, { position: 'fixed', left: '0', top: '0', zIndex: '9998', width: '0', height: '200px', borderRadius: '0 50% 50% 0 / 0 50% 50% 0', background: 'var(--ink, #111)', opacity: '0', pointerEvents: 'none', willChange: 'width, opacity, top' });
    css(chip, { position: 'fixed', left: '0', top: '0', zIndex: '9999', height: '44px', minWidth: '44px', padding: '0 15px 0 16px', boxSizing: 'border-box', borderRadius: '22px', background: 'var(--bg, #fff)', color: 'var(--ink, #111)', boxShadow: '0 6px 20px rgba(0,0,0,.16), 0 0 0 1px rgba(0,0,0,.06)', display: 'flex', alignItems: 'center', gap: '0', pointerEvents: 'none', opacity: '0', transform: 'translate3d(-60px,0,0)', willChange: 'transform, opacity', transition: 'background-color .2s ease, color .2s ease, gap .26s cubic-bezier(.34,1.56,.64,1)', fontFamily: "'Inter', system-ui, sans-serif", fontSize: '14px', fontWeight: '600', letterSpacing: '-0.1px', whiteSpace: 'nowrap' });
    css(ic, { flex: 'none', width: '10px', height: '10px', borderLeft: '2px solid currentColor', borderBottom: '2px solid currentColor', transform: 'rotate(45deg)', boxSizing: 'border-box', transition: 'transform .26s cubic-bezier(.34,1.56,.64,1)' });
    css(lab, { display: 'inline-block', maxWidth: '0', overflow: 'hidden', opacity: '0', transition: 'max-width .3s cubic-bezier(.34,1.4,.64,1), opacity .18s ease' });
    chip.append(ic, lab); host.append(blob, chip);
    return (ui = { host, blob, chip, ic, lab, hit: false });
  }
  function show(dx, y, dy) {
    const u = build(hostOf(g.e)), k = 1 - Math.exp(-dx / 150), p = Math.min(1, dx / 96), hit = p >= 1;
    const cy = Math.max(12, Math.min(W.innerHeight - 56, y - 22)), tilt = Math.max(-9, Math.min(9, dy * 0.06));
    if (!u.lab.textContent) u.lab.textContent = (g.e.label && g.e.label()) || 'Retour';
    css(u.blob, { transition: 'top .14s ease-out', top: (cy + 22 - 100) + 'px', width: (4 + 30 * k) + 'px', opacity: String(0.04 + 0.08 * p) });
    u.chip.style.top = cy + 'px';
    u.chip.style.opacity = String(Math.min(1, p * 1.5));
    u.chip.style.transform = 'translate3d(' + (-60 + 88 * k) + 'px,0,0) rotate(' + tilt + 'deg) scale(' + (0.66 + 0.34 * p) + ')';
    if (hit !== u.hit) {
      u.hit = hit;
      u.chip.style.background = hit ? 'var(--ink, #111)' : 'var(--bg, #fff)'; u.chip.style.color = hit ? 'var(--bg, #fff)' : 'var(--ink, #111)';
      u.chip.style.gap = hit ? '8px' : '0'; u.lab.style.maxWidth = hit ? '90px' : '0'; u.lab.style.opacity = hit ? '1' : '0';
      u.ic.style.transform = hit ? 'rotate(45deg) translate(-1px,1px)' : 'rotate(45deg)';
      if (hit) { try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
        if (!RM()) try { u.ic.animate([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '1px 0' }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' }); } catch (e) {} }
    }
  }
  function hide(go) {
    if (!ui) return; const u = ui, rm = RM(); u.hit = false;
    css(u.blob, { transition: 'width .34s cubic-bezier(.22,.9,.3,1), opacity .3s ease', width: '0', opacity: '0' });
    u.chip.style.transition = rm ? 'opacity .15s ease' : go ? 'transform .34s cubic-bezier(.3,.7,.2,1), opacity .3s ease .06s, background-color .2s, color .2s' : 'transform .46s cubic-bezier(.34,1.56,.64,1), opacity .24s ease, background-color .2s, color .2s';
    u.chip.style.transform = go ? 'translate3d(72px,0,0) scale(.82)' : 'translate3d(-60px,0,0) scale(.66)'; u.chip.style.opacity = '0';
    setTimeout(() => { if (u === ui && !g) { u.chip.style.gap = '0'; u.lab.style.maxWidth = '0'; u.lab.style.opacity = '0'; u.lab.textContent = ''; u.chip.style.background = 'var(--bg, #fff)'; u.chip.style.color = 'var(--ink, #111)'; u.chip.style.transition = 'background-color .2s ease, color .2s ease, gap .26s cubic-bezier(.34,1.56,.64,1)'; } }, 480);
  }
  function arrive(host) {
    if (RM()) return;
    const v = document.createElement('div'); v.setAttribute('aria-hidden', 'true');
    css(v, { position: 'fixed', inset: '0', zIndex: '9997', pointerEvents: 'none', background: 'linear-gradient(90deg, var(--bg, #fff) 0%, var(--bg, #fff) 35%, transparent 100%)' });
    host.appendChild(v);
    try { const a = v.animate([{ transform: 'translateX(-10%)', opacity: 0.9 }, { transform: 'translateX(70%)', opacity: 0 }], { duration: 440, easing: 'cubic-bezier(.2,.7,.25,1)', fill: 'forwards' }); a.onfinish = () => v.remove(); } catch (e) { v.remove(); }
  }
  function down(ev) {
    g = null; if (ev.touches.length !== 1) return;
    const p = ev.touches[0], z = Math.max(72, W.innerWidth / 3); if (p.clientX > z) return;
    const t = ev.target; if (t && t.closest && t.closest('input[type="range"], textarea, [contenteditable="true"]')) return;
    const e = pick(); if (!e) return;
    try { if (e.veto && e.veto(p.clientX, p.clientY, t)) return; } catch (x) { return; }
    if (scrollsBack(t)) return;
    g = { e, x: p.clientX, y: p.clientY, ax: null, lx: p.clientX, lt: Date.now(), v: 0, dx: 0 };
  }
  function move(ev) {
    if (!g) return; let busy = false; try { busy = g.e.busy && g.e.busy(); } catch (x) {}
    if (busy || ev.touches.length !== 1) { const had = g.ax === 'x'; g = null; if (had) hide(false); return; }
    const p = ev.touches[0], dx = p.clientX - g.x, dy = p.clientY - g.y;
    if (!g.ax) { if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; g.ax = dx > 0 && dx > Math.abs(dy) * 1.3 ? 'x' : 'y'; if (g.ax === 'y') { g = null; return; } }
    if (ev.cancelable) ev.preventDefault();
    const now = Date.now(); g.v = g.v * 0.4 + 0.6 * ((p.clientX - g.lx) / Math.max(1, now - g.lt)); g.lx = p.clientX; g.lt = now; g.dx = dx;
    show(Math.max(0, dx), p.clientY, dy);
  }
  function up() {
    const s = g; g = null; if (!s || s.ax !== 'x') return;
    const go = s.dx > 96 || (s.dx > 36 && s.v > 0.45); hide(go);
    if (go) setTimeout(() => { let r = false; try { r = s.e.back(); } catch (x) {} if (r !== false) arrive(hostOf(s.e)); }, 90);
  }
  W.addEventListener('touchstart', down, { passive: true });
  W.addEventListener('touchmove', move, { passive: false });
  W.addEventListener('touchend', up, { passive: true });
  W.addEventListener('touchcancel', up, { passive: true });
  W.CarnetSwipe = {
    add(o) { const e = Object.assign({ level: 1 }, o, { n: ++seq }); list.push(e); return () => { const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); }; }
  };
  W.dispatchEvent(new Event('carnet-swipe-ready'));
})();
