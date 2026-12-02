/* Carnet · Tamis — anti-doublon (v15, 2 déc. 2026).
   Empile les articles qui racontent la même info, qu'ils viennent du même journal ou de plusieurs.
   Réglé sur une mesure de 45 flux / 1 067 articles relus à la main (outils/mesure-tamis.html) :
   - le titre est le meilleur signal, les noms propres et chiffres le confirment ; le texte seul trompe (gabarits des sources) ;
   - un direct, un titre générique (« Émission du 2 décembre ») ou une série d'une même source (« Bon plan : … ») ne s'empilent
     que sur une preuve exacte (même identifiant, même adresse) ;
   - deux articles d'une même source demandent plus de preuves que deux journaux différents.
   API : CarnetTamis.grouper(entrees, options) → piles ; CarnetTamis.paire(a, b) pour le diagnostic. */
(function () {
  if (window.CarnetTamis) return;

  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const STOP = new Set(('les des une est pour dans par sur avec qui que pas plus son ses aux ont ete sont mais elle ils leur leurs cette comme apres avant '
    + 'entre sans sous etre fait faire tout tous toute toutes tres aussi encore selon vers chez dont lors face contre peut doit deux trois quatre cinq '
    + 'notre votre nous vous elles ainsi alors quand quoi quel quelle quels quelles pourquoi comment voici voila ceux celle celui cela ceci depuis '
    + 'the and for with from that this was are has have will its after over into new says said what how why when who about more than been not').split(' '));
  const MOIS = /^(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/;
  const PREFIXE = /^\s*(en direct|direct|live|video|info|infos|alerte|breaking|exclusif|a la une|mise a jour|maj|update|urgent|replay|podcast)\s*[:\-–—|•.]\s*/;
  const DIRECT = /^\s*(en direct|direct|live)\b|\ben direct\b/;
  const GENERIQUE = /^(emission|edition|journal|integrale|l integrale|le brief|brief|podcast|replay|chronique|flash|bulletin|matinale|la matinale|le direct|resume|le resume|revue de presse)\b/;
  const stem = (w) => (w.length > 4 ? w.replace(/(s|x)$/, '') : w);

  // Mots du titre, sans les petits mots ni les préfixes de rubrique
  function motsTitre(t) {
    let s = fold(t);
    for (let i = 0; i < 3; i++) { const n = s.replace(PREFIXE, ''); if (n === s) break; s = n; }
    return s.replace(/[^a-z0-9%]+/g, ' ').split(' ').filter(w => (w.length >= 3 || /^\d{2,}$/.test(w)) && !STOP.has(w)).map(stem);
  }
  // Signature factuelle : nombres et mots à majuscule (noms propres, sigles). Les mots de tête de phrase comptent aussi
  // (« Nvidia : … »), les mots courants qui y tombent sont écartés par STOP et par le filtre des faits trop répandus.
  const TETE = new Set('apres avant avec dans pour quand comment pourquoi selon face entre malgre depuis pendant sans sous voici mort nouveau nouvelle premier premiere grand grande plus moins bon bonne'.split(' '));
  function signature(txt) {
    const o = new Set(), s = String(txt || '').slice(0, 600);
    s.replace(/\d[\d\s.,]*\s?%?/g, m => { const n = m.replace(/[\s.,]/g, ''); if (n.length >= 2 || /%/.test(n)) o.add('#' + n); return m; });
    s.split(/[.!?:;«»"“”()\n]+/).forEach(ph => ph.split(/[\s,]+/).forEach(w => {
      if (!/^[A-ZÉÈÀÂÎÔÛÇ]/.test(w)) return;
      const f = fold(w).replace(/^[a-z]['’]/, '').replace(/['’].*$/, '').replace(/[^a-z0-9-]+/g, '').replace(/-+$/, '');
      if (f.length >= 3 && !STOP.has(f) && !TETE.has(f) && !MOIS.test(f)) o.add(f);
    }));
    return o;
  }
  const inter = (a, b) => { let n = 0; a.forEach(w => { if (b.has(w)) n++; }); return n; };

  // t = mots du titre communs / tous (Jaccard), c = communs / titre le plus court, n = mots communs, s = faits communs
  function mesure(p, q, o) {
    const meme = p.k === q.k, A = meme ? p.twS : p.tw, B = meme ? q.twS : q.tw;
    if (!A.size || !B.size) return null;
    const n = inter(A, B);
    let s = 0; p.sg.forEach(w => { if (q.sg.has(w) && !o.commun.has(w)) s++; });
    return { t: n / (A.size + B.size - n), c: n / Math.min(A.size, B.size), n, s, min: Math.min(A.size, B.size), meme };
  }
  // Juge deux fiches préparées : renvoie la règle qui les empile, ou null
  function juge(p, q, o) {
    if (p.id === q.id) return 'même article';
    if (p.guid && p.guid === q.guid) return 'même identifiant';
    if (p.url && p.url === q.url) return 'même adresse';
    if (p.dt && q.dt && Math.abs(p.dt - q.dt) > o.fenetre) return null;
    if (p.direct || q.direct || p.generique || q.generique) return null;
    const meme = p.k === q.k;
    if (meme && (p.serie || q.serie)) return p.tn === q.tn && p.tn ? 'même titre' : null;
    const m = mesure(p, q, o); if (!m) return null;
    const { t, c, n, s } = m;
    // Même source : titres très proches (les mots de gabarit de la source sont déjà retirés)
    if (meme) return t >= 0.7 || (t >= 0.55 && (s >= 2 || c >= 0.9)) ? 'même source, même info' : null;
    if (t >= 0.6) return 'titre';
    if (t >= 0.5 && c >= 0.75) return 'titre';
    if (t >= 0.45 && s >= 2) return 'titre + faits';
    if (t >= 0.4 && s >= 3) return 'titre + faits';
    if (t >= 0.3 && s >= 4) return 'faits';
    if (c >= 0.8 && m.min >= 4 && s >= 2) return 'titre court inclus';
    if (c >= 0.75 && m.min >= 4 && s >= 4) return 'titre court inclus';
    return null;
  }

  // entrees : [{ it, k }] — it = article du moteur (id, t, d, body, link, date, guid, canonicalUrl, img), k = clé de la source
  // options : garde(id) → jamais rangé sous un autre (sauvegardé, annoté) ; lu(id) ; prefere(k) → bonus (source épinglée)
  function preparer(entrees, opt) {
    const o = Object.assign({ fenetre: 48 * 3600e3, garde: () => false, lu: () => false, prefere: () => 0 }, opt || {});
    const R = window.FeedResolver, canon = R && R.canonicalUrl ? R.canonicalUrl : () => '';
    const F = entrees.map(({ it, k }, i) => {
      const brut = it.t || it.title || '', tf = fold(brut), mots = motsTitre(brut);
      const utiles = mots.filter(w => !/^\d+$/.test(w) && !MOIS.test(w));
      const g = it.guid && String(it.guid).trim().length >= 8 ? String(it.guid).trim() : null;
      const pre = (brut.match(/^([^:|–—]{2,40})\s*[:|–—]\s+/) || [])[1];
      return { i, it, k, id: it.id, guid: g, url: it.canonicalUrl || canon(it.link || it.url) || null, dt: +(it.date || it.publishedAt) || 0,
        tn: mots.join(' '), tw: new Set(mots), direct: DIRECT.test(tf), generique: utiles.length < 2 || (GENERIQUE.test(tf.replace(/^[^a-z]+/, '')) && utiles.length < 4),
        pre: pre ? fold(pre).trim() : null, sgBrut: signature(brut + '. ' + (it.d || '')), garde: !!o.garde(it.id), lu: !!o.lu(it.id) };
    });
    // Par source : séries (même préfixe ≥ 3 fois), mots de gabarit des titres, noms répétés par la source (signatures, crédits)
    const parSrc = {};
    F.forEach(f => (parSrc[f.k] = parSrc[f.k] || []).push(f));
    Object.values(parSrc).forEach(L => {
      const cPre = {}, cMot = {}, cSig = {};
      L.forEach(f => { if (f.pre) cPre[f.pre] = (cPre[f.pre] || 0) + 1; f.tw.forEach(w => cMot[w] = (cMot[w] || 0) + 1); f.sgBrut.forEach(w => cSig[w] = (cSig[w] || 0) + 1); });
      const lim = Math.max(3, L.length * 0.15);
      L.forEach(f => {
        f.serie = !!(f.pre && cPre[f.pre] >= 3);
        f.twS = new Set([...f.tw].filter(w => cMot[w] < Math.max(3, L.length * 0.25)));
        f.sg = new Set([...f.sgBrut].filter(w => cSig[w] < lim));
      });
    });
    // Faits trop répandus (France, Ukraine…) : ils ne prouvent rien
    const df = {}; F.forEach(f => f.sg.forEach(w => df[w] = (df[w] || 0) + 1));
    o.commun = new Set(Object.keys(df).filter(w => df[w] > Math.max(12, F.length * 0.05)));
    return { F, o };
  }

  // Clé d'une paire d'articles (avis du lecteur, verdicts de l'IA) : identifiants triés
  const clePaire = (a, b) => (String(a) < String(b) ? a + '|' + b : b + '|' + a);
  // Empreinte d'un article lu, gardée 14 jours par l'app pour reconnaître la même info quand elle revient
  function empreinte(it) {
    const t = it.t || it.title || '';
    return { w: motsTitre(t), g: [...signature(t + '. ' + (it.d || ''))] };
  }

  // options en plus de preparer : avis / ia = { clePaire: true (même info) | false (différent) } — l'avis du lecteur passe avant l'IA ;
  // lus = [{ id, k, at, w, g }] empreintes des articles lus (mémoire « déjà lu »)
  function grouper(entrees, opt) {
    const t0 = Date.now(), { F, o } = preparer(entrees, opt), avis = (opt && opt.avis) || {}, ia = (opt && opt.ia) || {};
    const verdict = (a, b) => { const k = clePaire(a, b); return k in avis ? { v: !!avis[k], par: 'ton avis' } : k in ia ? { v: !!ia[k], par: 'arbitre IA' } : null; };
    // Paires à examiner : même identifiant, même adresse, ou au moins deux mots de titre en commun
    const paires = new Map(), add = (a, b) => { if (a === b) return; const x = Math.min(a, b), y = Math.max(a, b); paires.set(x * 1e6 + y, 1); };
    const parCle = new Map(), parMot = new Map(), parId = new Map();
    F.forEach(f => {
      if (f.id && !parId.has(f.id)) parId.set(f.id, f.i);
      [f.id && 'i' + f.id, f.guid && 'g' + f.guid, f.url && 'u' + f.url].forEach(c => { if (!c) return; const l = parCle.get(c); if (l) l.forEach(j => add(j, f.i)); else parCle.set(c, []); parCle.get(c).push(f.i); });
      f.tw.forEach(w => { if (!parMot.has(w)) parMot.set(w, []); parMot.get(w).push(f.i); });
    });
    const co = new Map();
    parMot.forEach(l => { if (l.length > 60) return; for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const key = l[a] * 1e6 + l[b]; const n = (co.get(key) || 0) + 1; co.set(key, n); if (n === 2) paires.set(key, 1); } });
    // Les avis « même info » relient aussi des titres sans mot commun (reformulés)
    const separes = [];
    [avis, ia].forEach(V => Object.keys(V).forEach(k => { const [a, b] = k.split('|'), x = parId.get(a), y = parId.get(b); if (x == null || y == null) return; if (V[k]) add(x, y); }));
    Object.keys(Object.assign({}, ia, avis)).forEach(k => { const v = verdict(...k.split('|')); if (v && !v.v) { const [a, b] = k.split('|'); if (parId.has(a) && parId.has(b)) separes.push([parId.get(a), parId.get(b)]); } });

    // Union des paires jugées identiques, sans jamais réunir deux articles gardés, dépasser la fenêtre ou réunir deux articles déclarés différents
    const P = F.map((f, i) => ({ r: i, garde: f.garde ? f.id : null, min: f.dt || Infinity, max: f.dt || 0 })), why = {}, doutes = [];
    const root = (i) => { while (P[i].r !== i) { P[i].r = P[P[i].r].r; i = P[i].r; } return i; };
    const exact = (r) => r === 'même article' || r === 'même identifiant' || r === 'même adresse';
    paires.forEach((_, key) => {
      const a = Math.floor(key / 1e6), b = key % 1e6, p = F[a], q = F[b];
      let r = juge(p, q, o);
      const v = verdict(p.id, q.id);
      if (v && !exact(r)) r = v.v ? v.par : null;
      if (!r) {
        // Zone grise : sources différentes, assez proches pour hésiter (mini-jeu « Même histoire ? » et arbitre IA)
        if (!v && p.k !== q.k && !p.direct && !q.direct && !p.generique && !q.generique && !(p.dt && q.dt && Math.abs(p.dt - q.dt) > o.fenetre)) {
          const m = mesure(p, q, o); if (m && (m.t >= 0.3 || (m.n >= 2 && m.s >= 3))) doutes.push({ a, b, score: m.t + m.s * 0.08 });
        }
        return;
      }
      const x = root(a), y = root(b); if (x === y) return;
      const X = P[x], Y = P[y];
      if (X.garde && Y.garde && X.garde !== Y.garde) return; // deux articles gardés différents (le même article lu dans deux flux, oui)
      const mn = Math.min(X.min, Y.min), mx = Math.max(X.max, Y.max);
      if (mx && mn !== Infinity && mx - mn > o.fenetre && !(v && v.v)) return;
      if (separes.some(([u, w]) => { const ru = root(u), rw = root(w); return (ru === x && rw === y) || (ru === y && rw === x); })) return;
      Y.r = x; X.garde = X.garde || Y.garde; X.min = mn; X.max = mx; why[b] = why[b] || r; why[a] = why[a] || r;
    });

    // Piles et carte du dessus : gardé > source suivie (prefere ≥ 20, sinon la pile sortirait du flux) > déjà lu > source épinglée > texte complet > image > première publiée
    const piles = new Map();
    F.forEach(f => { const r = root(f.i); if (!piles.has(r)) piles.set(r, []); piles.get(r).push(f); });
    // Mémoire « déjà lu » : une pile dont aucun article n'est lu, mais qui raconte une info lue ces 14 derniers jours
    const lus = ((opt && opt.lus) || []).map(e => ({ ...e, ws: new Set(e.w || []), gs: new Set(e.g || []) })), parMotLu = new Map();
    lus.forEach((e, n) => e.ws.forEach(w => { if (!parMotLu.has(w)) parMotLu.set(w, []); parMotLu.get(w).push(n); }));
    const memoire = (L) => {
      if (!lus.length || L.some(f => f.lu)) return null;
      const ids = new Set(L.map(f => f.id)); let best = null;
      L.forEach(f => {
        if (f.direct || f.generique || f.tw.size < 3) return;
        const cpt = new Map(); f.tw.forEach(w => (parMotLu.get(w) || []).forEach(n => cpt.set(n, (cpt.get(n) || 0) + 1)));
        cpt.forEach((nb, n) => {
          const e = lus[n]; if (nb < 2 || ids.has(e.id)) return;
          const t = nb / (f.tw.size + e.ws.size - nb), c = nb / Math.min(f.tw.size, e.ws.size);
          let sg = 0; f.sgBrut.forEach(w => { if (e.gs.has(w) && !o.commun.has(w)) sg++; });
          // Lu il y a moins de 48 h : mêmes règles que l'empilement (l'article lu a seulement quitté son flux).
          // Plus ancien : plus exigeant, car une affaire qui avance garde ses noms mais change ses faits.
          const mn = Math.min(f.tw.size, e.ws.size), recent = !f.dt || Math.abs(f.dt - e.at) <= o.fenetre;
          const ok = recent ? (t >= 0.6 || (t >= 0.5 && c >= 0.75) || (t >= 0.45 && sg >= 2) || (t >= 0.4 && sg >= 3) || (t >= 0.3 && sg >= 4) || (c >= 0.8 && mn >= 4 && sg >= 2))
            : (t >= 0.6 || (t >= 0.45 && sg >= 3) || (c >= 0.8 && mn >= 4 && sg >= 3));
          if (ok && (!best || e.at > best.at)) best = { id: e.id, k: e.k, at: e.at, t: e.t || '' };
        });
      });
      return best;
    };
    const out = [];
    piles.forEach(L => {
      const tot = Math.min(...L.map(f => f.dt || Infinity));
      const note = (f) => (f.garde ? 10000 : 0) + (f.lu ? 500 : 0) + (+o.prefere(f.k) || 0) * 100 + (String(f.it.body || '').length >= 400 ? 4 : 0)
        + (f.it.img ? 2 : 0) + (f.it.d ? 1 : 0) + (f.dt && f.dt === tot ? 1 : 0) - (f.serie ? 1 : 0);
      L.sort((a, b) => note(b) - note(a) || (a.dt || 0) - (b.dt || 0) || a.i - b.i);
      out.push({ lead: L[0].i, membres: L.slice(1).map(f => ({ i: f.i, raison: why[f.i] || why[L[0].i] || '' })), dejaLu: memoire(L) });
    });
    out.sort((a, b) => a.lead - b.lead);
    // Doutes restants : pas déjà dans la même pile, les plus proches d'abord, une seule fois par paire
    const vu = new Set(), D = [];
    doutes.sort((x, y) => y.score - x.score).forEach(d => { if (root(d.a) === root(d.b)) return; const k = clePaire(F[d.a].id, F[d.b].id); if (vu.has(k)) return; vu.add(k); if (D.length < 40) D.push({ a: F[d.a].id, b: F[d.b].id, ka: F[d.a].k, kb: F[d.b].k, score: +d.score.toFixed(2) }); });
    // Bilan du dernier passage (compteur du Profil, mini-jeu, arbitre IA, diagnostic)
    const raisons = {}; out.forEach(p => p.membres.forEach(m => { raisons[m.raison] = (raisons[m.raison] || 0) + 1; }));
    window.CarnetTamis.dernier = { at: Date.now(), ms: Date.now() - t0, articles: F.length, piles: out.filter(p => p.membres.length).length, empiles: F.length - out.length, raisons, doutes: D, dejaLu: out.filter(p => p.dejaLu).length };
    return out.map(p => ({ lead: entrees[p.lead], membres: p.membres.map(m => Object.assign({ raison: m.raison }, entrees[m.i])), dejaLu: p.dejaLu }));
  }

  // Diagnostic : pourquoi deux articles s'empilent (ou pas), sans le contexte des autres articles de leur source
  function paire(a, b) {
    const g = grouper([a, b]);
    return g.length === 1 ? (g[0].membres[0].raison || 'empilés') : null;
  }

  window.CarnetTamis = { version: 2, grouper, paire, motsTitre, signature, preparer, mesure, juge, empreinte, clePaire };
})();
