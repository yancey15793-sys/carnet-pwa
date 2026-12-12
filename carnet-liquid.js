/* Carnet — Liquid Glass de la barre d'onglets du bas (v28), de la barre du haut sur mobile (v29) du mini-lecteur (v30) du bouton « revenir en haut » (v31) du toast (v32), des menus (v33), de la barre des dossiers sur mobile (v35) de la barre d'outils de l'article (v37) et du lecteur podcast (v39).
   Le style vient du bloc <style> « Liquid Glass » d'index.html ; ce module ajoute deux choses :
   1. la lentille de la barre du bas de l'onglet actif s'étire pendant qu'elle glisse (classe sur <html>, aucun nœud géré par React n'est touché) ;
   2. sur Chromium seulement, une vraie réfraction des bords : un filtre SVG (feDisplacementMap + dispersion
      des couleurs) appliqué en backdrop-filter. Safari et iOS n'acceptent pas url() dans backdrop-filter :
      ils gardent le verre flou avec reflets, sans déformation. */
(function () {
  if (window.CarnetLiquid) return; // le moteur exécute deux fois les scripts du <helmet>
  var SEL = 'nav[aria-label="Navigation principale"]';
  var root = document.documentElement;
  var ua = navigator.userAgentData;
  var chromium = !!(ua && ua.brands && ua.brands.some(function (b) { return /Chromium/.test(b.brand); }))
    && window.CSS && CSS.supports('backdrop-filter', 'url(#a)');
  var api = window.CarnetLiquid = { refraction: chromium };

  // ---- Carte de déplacement : même profil que le shader de la démo (bord bombé, nul au centre).
  var NS = 'http://www.w3.org/2000/svg', svg = null;
  function sdBox(px, py, hx, hy, r) {
    var qx = Math.abs(px) - hx + r, qy = Math.abs(py) - hy + r;
    var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
  }
  function buildMap(w, h, r) {
    var bez = Math.min(18, h / 2), maxOff = Math.min(11, h / 4), S = maxOff * 2.2;
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data;
    var hx = w / 2, hy = h / 2, rs = Math.min(hx, hy, Math.max(r, bez * 1.1));
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var px = x + 0.5 - hx, py = y + 0.5 - hy;
      var dist = sdBox(px, py, hx, hy, r), dx = 0, dy = 0;
      if (dist < 0) {
        var nx = sdBox(px + 0.5, py, hx, hy, rs) - sdBox(px - 0.5, py, hx, hy, rs);
        var ny = sdBox(px, py + 0.5, hx, hy, rs) - sdBox(px, py - 0.5, hx, hy, rs);
        var nl = Math.sqrt(nx * nx + ny * ny) || 1;
        var t = Math.min(1, -dist / bez), p = Math.pow(1 - t, 3) * (1 + 2 * t);
        p = 1 - Math.sqrt(1 - p * p * 0.98);
        var m = maxOff * p; dx = -nx / nl * m; dy = -ny / nl * m; // on lit plus vers le centre : le bord grossit
      }
      var i = (y * w + x) * 4;
      d[i] = 128 + dx / S * 255; d[i + 1] = 128 + dy / S * 255; d[i + 2] = 128; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return { url: c.toDataURL(), S: S };
  }
  function filterFor(id) {
    if (!svg) {
      svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
      document.body.appendChild(svg);
    }
    var f = svg.querySelector('#' + id);
    if (f) return f;
    f = document.createElementNS(NS, 'filter');
    f.id = id;
    ['x', 'y'].forEach(function (k) { f.setAttribute(k, 0); });
    f.setAttribute('filterUnits', 'userSpaceOnUse');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    f.innerHTML = '<feImage result="map" preserveAspectRatio="none"/>' +
      ['1,0,0,0,0 0,0,0,0,0 0,0,0,0,0 0,0,0,1,0', '0,0,0,0,0 0,1,0,0,0 0,0,0,0,0 0,0,0,1,0', '0,0,0,0,0 0,0,0,0,0 0,0,1,0,0 0,0,0,1,0'].map(function (mx, k) {
        return '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" result="d' + k + '"/>' +
          '<feColorMatrix in="d' + k + '" type="matrix" values="' + mx + '" result="c' + k + '"/>';
      }).join('') +
      '<feComposite in="c0" in2="c1" operator="arithmetic" k2="1" k3="1" result="rg"/>' +
      '<feComposite in="rg" in2="c2" operator="arithmetic" k2="1" k3="1"/>';
    svg.appendChild(f);
    return f;
  }
  // Une surface de verre : la barre du bas (la nav elle-même) et la capsule du haut (le ::before de la rangée de l'en-tête).
  var GLASS = [
    { id: 'cn-lg', sel: SEL, size: function (el) { var b = el.getBoundingClientRect(); return { w: b.width, h: b.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || b.height / 2 }; } },
    { id: 'cn-lg-top', sel: 'header[data-screen-label="Barre du haut"] > div', size: function (el) {
      if (window.innerWidth >= 768) return null; // capsule sur mobile seulement
      var cs = getComputedStyle(el, '::before'), b = el.getBoundingClientRect();
      var w = b.width - (parseFloat(cs.left) || 0) - (parseFloat(cs.right) || 0), h = b.height - (parseFloat(cs.top) || 0) - (parseFloat(cs.bottom) || 0);
      return { w: w, h: h, r: parseFloat(cs.borderTopLeftRadius) || h / 2 };
    } },
    { id: 'cn-lg-vx', sel: '[data-screen-label="Lecteur vocal"]', size: function (el) { var b = el.getBoundingClientRect(); return { w: b.width, h: b.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || b.height / 2 }; } },
    // offsetWidth : le bouton apparaît avec un scale(0.9), la carte doit suivre sa taille réelle
    { id: 'cn-lg-btt', sel: 'button[aria-label="Revenir en haut"]', size: function (el) { var w = el.offsetWidth, h = el.offsetHeight; return { w: w, h: h, r: Math.min(w, h) / 2 }; } },
    // le toast : toujours présent (opacité 0 au repos), largeur selon le message ; offsetWidth car il glisse par transform
    { id: 'cn-lg-ts', sel: '[role="status"][aria-live="polite"]', size: function (el) { var w = el.offsetWidth, h = el.offsetHeight; return { w: w, h: h, r: Math.min(h / 2, parseFloat(getComputedStyle(el).borderTopLeftRadius) || h / 2) }; } },
    // menu flottant (v33) : réglages de lecture d'un article. La feuille Menu n'a pas de réfraction (grande, redimensionnée en glissant).
    { id: 'cn-lg-rl', sel: '[data-m="pop"][data-screen-label="Réglages de lecture"]', size: popSize },
    // barre des dossiers (v35, mobile) : capsule en ::after, 8px des côtés, 4px en haut et en bas de la rangée « Tous ⌄ » (56px).
    // Réfraction seulement liste fermée : la hauteur ne dépend que de la rangée, donc l'ouverture ne recalcule rien.
    { id: 'cn-lg-fd', sel: '[data-screen-label="Dossiers · Liste verticale"]', size: function (el) {
      if (window.innerWidth >= 768) return null;
      var bt = el.querySelector('button[aria-label="Choisir un dossier"]'), h = (bt ? bt.offsetHeight : 56) - 8;
      return { w: el.offsetWidth - 16, h: h, r: 22 };
    } },
    // barre d'outils de l'article (v37) : capsule en ::before de la rangée, toutes largeurs
    { id: 'cn-lg-rd', sel: '[data-rd-bar] > div:first-child', size: function (el) {
      var cs = getComputedStyle(el, '::before'), w = el.offsetWidth - (parseFloat(cs.left) || 0) - (parseFloat(cs.right) || 0), h = el.offsetHeight - (parseFloat(cs.top) || 0) - (parseFloat(cs.bottom) || 0);
      return { w: w, h: h, r: parseFloat(cs.borderTopLeftRadius) || h / 2 };
    } },
    // lecteur podcast flottant (v39) : centré par translateX(-50%), donc offsetWidth
    { id: 'cn-lg-pl', sel: '[data-lg-pl]', size: function (el) { var w = el.offsetWidth, h = el.offsetHeight; return { w: w, h: h, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 22 }; } }
  ];
  function popSize(el) { var w = el.offsetWidth, h = el.offsetHeight; if (!w || !h) return null; return { w: w, h: h, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 18 }; }
  function refract(gs) {
    var el = gs.el; if (!el || !el.isConnected) return;
    var z = gs.size(el); if (!z) return;
    var w = Math.round(z.w), h = Math.round(z.h);
    if (w < 40 || h < 20) return;
    var key = w + 'x' + h + 'r' + z.r;
    if (key === gs.key) return;
    gs.key = key;
    var f = filterFor(gs.id), m = buildMap(w, h, Math.min(z.r, h / 2));
    var img = f.querySelector('feImage'), maps = f.querySelectorAll('feDisplacementMap');
    img.setAttribute('href', m.url);
    img.setAttribute('x', 0); img.setAttribute('y', 0);
    img.setAttribute('width', w); img.setAttribute('height', h);
    f.setAttribute('width', w); f.setAttribute('height', h);
    // dispersion : le rouge dévie un peu plus que le vert, le bleu un peu moins
    [1.18, 1, 0.82].forEach(function (k, i) { maps[i].setAttribute('scale', (m.S * k).toFixed(2)); });
    root.classList.add('cn-lg-ref');
  }
  function watchGlass() {
    if (!chromium) return;
    GLASS.forEach(function (gs) {
      var el = document.querySelector(gs.sel);
      if (el !== gs.el) {
        if (gs.ro) gs.ro.disconnect();
        gs.el = el; gs.key = '';
        if (el && window.ResizeObserver) { gs.ro = new ResizeObserver(function () { refract(gs); }); gs.ro.observe(el); }
      }
    });
  }

  // ---- Lentille : s'étire quand l'onglet actif change
  var cur = null, mo = null, lastIdx = -1, flip = 0;
  function activeIdx(nav) {
    var bs = nav.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) if (bs[i].getAttribute('aria-current') === 'page') return i;
    return -1;
  }
  function onChange() {
    if (!cur) return;
    var i = activeIdx(cur);
    if (i !== lastIdx && lastIdx >= 0 && i >= 0) {
      root.style.setProperty('--cn-lg-dir', i > lastIdx ? '0%' : '100%');
      root.classList.remove('cn-lg-a', 'cn-lg-b');
      void root.offsetWidth;
      root.classList.add((flip = 1 - flip) ? 'cn-lg-a' : 'cn-lg-b');
    }
    lastIdx = i;
  }
  function watch() {
    var nav = document.querySelector(SEL);
    watchGlass();
    if (nav === cur) return;
    if (mo) mo.disconnect();
    cur = nav; lastIdx = -1;
    if (!nav) return;
    lastIdx = activeIdx(nav);
    mo = new MutationObserver(onChange);
    mo.observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  }
  function start() { watch(); setInterval(watch, 700); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
