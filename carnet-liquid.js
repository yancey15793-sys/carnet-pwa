/* Carnet — Liquid Glass de la barre d'onglets du bas (v28).
   Le style vient du bloc <style> « Liquid Glass » d'index.html ; ce module ajoute deux choses :
   1. la lentille de l'onglet actif s'étire pendant qu'elle glisse (classe sur <html>, aucun nœud géré par React n'est touché) ;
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
  var NS = 'http://www.w3.org/2000/svg', svg, feImg, maps = [], lastKey = '';
  function sdBox(px, py, hx, hy, r) {
    var qx = Math.abs(px) - hx + r, qy = Math.abs(py) - hy + r;
    var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
  }
  function buildMap(w, h, r) {
    var bez = Math.min(18, h / 2), maxOff = 11, S = maxOff * 2.2;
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
  function ensureSvg() {
    if (svg) return;
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
    svg.innerHTML = '<filter id="cn-lg" x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">' +
      '<feImage result="map" preserveAspectRatio="none"/>' +
      ['1,0,0,0,0 0,0,0,0,0 0,0,0,0,0 0,0,0,1,0', '0,0,0,0,0 0,1,0,0,0 0,0,0,0,0 0,0,0,1,0', '0,0,0,0,0 0,0,0,0,0 0,0,1,0,0 0,0,0,1,0'].map(function (mx, k) {
        return '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" result="d' + k + '"/>' +
          '<feColorMatrix in="d' + k + '" type="matrix" values="' + mx + '" result="c' + k + '"/>';
      }).join('') +
      '<feComposite in="c0" in2="c1" operator="arithmetic" k2="1" k3="1" result="rg"/>' +
      '<feComposite in="rg" in2="c2" operator="arithmetic" k2="1" k3="1"/>' +
      '</filter>';
    feImg = svg.querySelector('feImage');
    maps = [].slice.call(svg.querySelectorAll('feDisplacementMap'));
    document.body.appendChild(svg);
  }
  function refract(nav) {
    var b = nav.getBoundingClientRect(), w = Math.round(b.width), h = Math.round(b.height);
    if (w < 40 || h < 20) return;
    var r = parseFloat(getComputedStyle(nav).borderTopLeftRadius) || h / 2;
    var key = w + 'x' + h + 'r' + r;
    if (key === lastKey) return;
    lastKey = key;
    ensureSvg();
    var m = buildMap(w, h, Math.min(r, h / 2));
    feImg.setAttribute('href', m.url);
    feImg.setAttribute('x', 0); feImg.setAttribute('y', 0);
    feImg.setAttribute('width', w); feImg.setAttribute('height', h);
    var f = svg.querySelector('filter'); f.setAttribute('width', w); f.setAttribute('height', h);
    // dispersion : le rouge dévie un peu plus que le vert, le bleu un peu moins
    [1.18, 1, 0.82].forEach(function (k, i) { maps[i].setAttribute('scale', (m.S * k).toFixed(2)); });
    root.classList.add('cn-lg-ref');
  }

  // ---- Lentille : s'étire quand l'onglet actif change
  var cur = null, mo = null, ro = null, lastIdx = -1, flip = 0;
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
    if (nav === cur) return;
    if (mo) mo.disconnect(); if (ro) ro.disconnect();
    cur = nav; lastIdx = -1; lastKey = '';
    if (!nav) { root.classList.remove('cn-lg-ref'); return; }
    lastIdx = activeIdx(nav);
    mo = new MutationObserver(onChange);
    mo.observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
    if (chromium && window.ResizeObserver) { ro = new ResizeObserver(function () { refract(nav); }); ro.observe(nav); }
  }
  function start() { watch(); setInterval(watch, 700); }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
