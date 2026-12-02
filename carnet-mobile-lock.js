// Verrou mobile : pas de zoom involontaire, pas de dérive horizontale. Idempotent.
(function () {
  if (window.__carnetLock) return; window.__carnetLock = 1;
  var d = document, VP = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover';
  var m = d.querySelector('meta[name="viewport"]');
  if (!m) { m = d.createElement('meta'); m.name = 'viewport'; d.head.appendChild(m); }
  m.setAttribute('content', VP);
  var s = d.createElement('style'); s.id = 'carnet-mobile-lock';
  s.textContent =
    'html,body{max-width:100%;overflow-x:clip;overscroll-behavior-x:none;-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-tap-highlight-color:transparent}' +
    'html{touch-action:pan-x pan-y}' +
    'body *{touch-action:manipulation}' +
    '[data-carousel],[data-car-sc],[data-pp-car],[data-fx-scroll]{overscroll-behavior-x:contain}' +
    'img,video,iframe,svg,canvas{max-width:100%}' +
    '@supports not (overflow:clip){html,body{overflow-x:hidden}}';
  (d.head || d.documentElement).appendChild(s);
  // iOS ignore user-scalable=no : on bloque pincement et double-tap.
  var stop = function (e) { e.preventDefault(); };
  d.addEventListener('gesturestart', stop, { passive: false });
  d.addEventListener('gesturechange', stop, { passive: false });
  d.addEventListener('touchmove', function (e) { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
  var last = 0;
  d.addEventListener('touchend', function (e) {
    var n = Date.now(), t = e.target;
    if (n - last < 300 && !(t.closest && t.closest('input,textarea,select,[contenteditable]'))) e.preventDefault();
    last = n;
  }, { passive: false });
  // Si un zoom s'est quand même produit (rotation, clavier), on recale à 1.
  var vv = window.visualViewport;
  if (vv) vv.addEventListener('resize', function () {
    if (vv.scale > 1.01) { m.setAttribute('content', VP + ', width=device-width'); setTimeout(function () { m.setAttribute('content', VP); }, 60); }
    if (window.scrollX) window.scrollTo(0, window.scrollY);
  });
  window.addEventListener('scroll', function () { if (window.scrollX) window.scrollTo(0, window.scrollY); }, { passive: true });
})();
