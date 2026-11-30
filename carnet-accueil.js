/* Carnet · Accueil — modèle partagé des pistes A/B/C (oct. 2026).
   Flux réels via CarnetEngine (repli démo), passages mémorisés, regroupement par sujet,
   veilles, journée, À explorer, surprise, édition, arrivées en direct. */
(function () {
  if (window.CarnetAccueil) return;
  const H = 36e5, M = 6e4;
  const LSG = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const LSS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const SRC = {
    lm: { n: 'Le Monde', u: 'https://www.lemonde.fr/rss/une.xml', c: '#0a3c6e' },
    fi: { n: 'France Info', u: 'https://www.francetvinfo.fr/titres.rss', c: '#d20000' },
    lf: { n: 'Le Figaro', u: 'https://www.lefigaro.fr/rss/figaro_actualites.xml', c: '#1a3060' },
    li: { n: 'Libération', u: 'https://www.liberation.fr/arc/outboundfeeds/rss/', c: '#e8000d' },
    f24: { n: 'France 24', u: 'https://www.france24.com/fr/monde/rss', c: '#003f8e' },
    ci: { n: 'Courrier international', u: 'https://www.courrierinternational.com/feed/all/rss.xml', c: '#b8860b' },
    nu: { n: 'Numerama', u: 'https://www.numerama.com/feed/', c: '#6c63ff' },
    tc: { n: 'The Conversation', u: 'https://theconversation.com/fr/articles.atom', c: '#d8352a' }
  };
  const RARE = ['tc', 'ci', 'nu'];
  const VEILLES = [
    { id: 'pol', title: 'Budget & Assemblée', re: /budget|assembl|député|sénat|gouvernement|premier ministre|49\.3|motion de censure|matignon/i },
    { id: 'ia', title: 'IA & numérique', re: /\bia\b|intelligence artificielle|openai|chatgpt|numérique|algorithm|google|apple|meta\b|microsoft|nvidia/i },
    { id: 'cli', title: 'Climat', re: /climat|météo|tempête|canicule|inondation|sécheresse|cop\s?\d|carbone|biodiversit|vigilance/i },
    { id: 'mon', title: 'Ukraine & Europe', re: /ukrain|russie|poutine|zelensky|kiev|kyiv|otan|bruxelles|union européenne|\bue\b/i }
  ];
  const DEMO = [
    ['lm', 0.3, 'Budget 2027 : l’Assemblée adopte la partie recettes après une nuit de débats', 'Le texte passe à 14 voix près. Le gouvernement évite le recours au 49.3 mais concède trois amendements sur la fiscalité des héritages.'],
    ['fi', 0.6, 'Budget : ce que contient la partie recettes adoptée cette nuit à l’Assemblée', 'Taxe sur les hauts patrimoines, gel du barème, niches fiscales : les mesures votées, une par une.'],
    ['lf', 1.1, 'Budget 2027 : à l’Assemblée, une nuit de débats et un vote serré', '« Nous avons tenu sans 49.3 », s’est félicité le rapporteur général à la sortie de l’hémicycle.'],
    ['li', 1.6, 'Budget : à gauche, la taxe sur les héritages divise encore', 'Les socialistes saluent une avancée, les insoumis dénoncent un « trompe-l’œil fiscal ».'],
    ['f24', 2.2, 'Tempête Ciarán II : quatorze départements en vigilance orange vents violents', 'Des rafales jusqu’à 130 km/h sont attendues mercredi sur la façade atlantique.'],
    ['fi', 2.5, 'Tempête : la SNCF supprime des trains en Bretagne et en Normandie mercredi', 'Les TER seront remplacés par des cars sur six lignes. Les TGV circuleront à vitesse réduite.'],
    ['lm', 3.1, 'Tempête : pourquoi les vents violents d’automne arrivent plus tôt', 'Les eaux de l’Atlantique, plus chaudes que la normale, alimentent des dépressions plus creuses.'],
    ['nu', 3.4, 'IA : Bruxelles publie les premières règles d’application de l’AI Act', 'Les modèles dits « à risque systémique » devront publier un résumé de leurs données d’entraînement.'],
    ['lf', 4.0, 'Intelligence artificielle : les entreprises françaises face aux nouvelles règles européennes', 'Un an pour se mettre en conformité, des amendes jusqu’à 7 % du chiffre d’affaires.'],
    ['ci', 4.4, 'Ukraine : à Kyiv, l’hiver approche et les coupures de courant reprennent', 'La presse ukrainienne décrit des quartiers privés d’électricité quatre heures par jour.'],
    ['f24', 5.0, 'Ukraine : l’Union européenne débloque une nouvelle aide énergétique', 'Générateurs, transformateurs, pièces détachées : Bruxelles promet des livraisons avant décembre.'],
    ['tc', 5.6, 'Pourquoi nous retenons mieux ce que nous lisons sur papier', 'Une chercheuse en sciences cognitives revient sur vingt ans d’études comparant lecture papier et écran.'],
    ['li', 6.2, 'Logement : les taux de crédit repassent sous la barre des 3 %', 'Pour la première fois depuis 2022, les courtiers constatent une reprise nette des demandes.'],
    ['lm', 7.0, 'Prix Goncourt : les quatre finalistes dévoilés', 'Deux premiers romans figurent dans la dernière sélection, une première depuis 2010.'],
    ['fi', 7.5, 'Grève SNCF jeudi : les prévisions de trafic ligne par ligne', 'Un TGV sur deux en moyenne, trafic quasi normal en Île-de-France.'],
    ['lf', 8.2, 'Grève SNCF : la direction et les syndicats se retrouvent ce mercredi', 'La question des primes de fin d’année reste le principal point de blocage.'],
    ['nu', 9.0, 'Ce petit capteur mesure la qualité de l’air de votre salon', 'Testé pendant un mois : précis sur le CO₂, beaucoup moins sur les particules fines.'],
    ['ci', 10.5, 'Au Japon, les villages qui se vident se réinventent en résidences d’artistes', 'Reportage dans la préfecture de Tokushima, où 30 % des maisons sont inoccupées.'],
    ['tc', 12.0, 'Climat : ce que les carottes de glace nous disent des siècles à venir', 'Les bulles d’air piégées dans l’Antarctique racontent 800 000 ans d’atmosphère.'],
    ['f24', 13.5, 'COP31 : les pays insulaires réclament un fonds d’urgence', 'Ils demandent 100 milliards de dollars par an pour les pertes et dommages.'],
    ['lm', 15.0, 'Le Louvre rouvre son aile Denon après dix-huit mois de travaux', 'Nouvel éclairage, parcours repensé et une salle entière consacrée aux dessins de Delacroix.'],
    ['li', 17.0, 'Ligue des champions : Paris s’impose à Munich au bout du suspense', 'Un but dans le temps additionnel qui relance tout dans le groupe.'],
    ['fi', 19.0, 'Assemblée : le débat budgétaire reprend dans un hémicycle sous tension', 'Le gouvernement compte ses voix avant le vote sur la partie recettes.'],
    ['lm', 0.1, 'Tempête : Météo-France élargit la vigilance orange à six nouveaux départements', 'Vingt départements sont désormais concernés. Les rafales pourraient dépasser 140 km/h en pointe.'],
    ['nu', 0.05, 'IA : la Cnil ouvre une consultation sur les assistants vocaux à la maison', 'Les fabricants ont jusqu’au 15 décembre pour répondre au questionnaire.']
  ];
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const STOP = new Set('alors avant avoir cette celle ceux dans depuis elles entre etre etait fait faire leurs mais meme nous pour plus sans selon sont sous tous tout toute toutes tres vous apres aussi autre autres comme encore quand quoi deux trois quatre dont lors contre face vers chez peut doit veut ainsi notre votre leur quel quelle quels quelles enfin cela ceci voici voila pourquoi comment combien donc parce juste moins bien premier premiere nouvelle nouveau nouvelles nouveaux grand grande grands grandes petit petite selon cette direct video photos ligne heure heures jours annee annees fois'.split(' '));
  const toks = (t) => new Set(norm(t).split(/[^a-z0-9]+/).filter(w => w.length >= 5 && !STOP.has(w)));
  const shared = (A, B) => { let n = 0; A.forEach(w => { if (B.has(w)) n++; }); return n; };

  /* honest (setOpts) : aucune « arrivée » mise en réserve, pas de démo à 9 s ; refresh() relit les flux et ne compte comme arrivées que les articles vraiment nouveaux. */
  const S = { subs: new Set(), model: null, pool: [], reserve: [], real: false, loading: true, wx: null, read: LSG('carnet-accueil-read-v1', {}), arrivals: [], rr: 0, timers: [], honest: false, ok: 0, fail: 0, syncAt: 0, own: false, refreshing: false };
  const visits = (() => {
    const now = Date.now(); let v = LSG('carnet-accueil-visits-v1', []).filter(t => now - t < 7 * 864e5);
    let prev;
    if (!v.length) { const d0 = new Date(); d0.setHours(7, 48, 0, 0); v = [Math.min(+d0, now - 5 * H), now - (3 * H + 12 * M)]; }
    const last = v[v.length - 1];
    if (now - last > 10 * M) { prev = last; v.push(now); } else prev = v.length > 1 ? v[v.length - 2] : last - 3 * H;
    LSS('carnet-accueil-visits-v1', v.slice(-30));
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return { prev, all: v, today: v.filter(t => t >= +d) };
  })();
  S.rr = (LSG('carnet-accueil-surprise-v1', 0) + 1) % 3; LSS('carnet-accueil-surprise-v1', S.rr);

  function demoPool() {
    const now = Date.now();
    return DEMO.map(([s, h, t, d], i) => ({ id: 'd' + i, s, t, d, body: d, img: null, link: '#', date: now - h * H, demo: true }));
  }
  function emit() { if (!S.pool.length) return; S.model = build(); S.subs.forEach(f => { try { f(S.model); } catch (e) {} }); }

  function build() {
    const now = Date.now(), prev = visits.prev, arts = S.pool.slice().sort((a, b) => b.date - a.date);
    arts.forEach(a => { a.tk = a.tk || toks(a.t + ' ' + (a.d || '').slice(0, 140)); a.src = SRC[a.s] ? SRC[a.s].n : a.s; a.c = SRC[a.s] ? SRC[a.s].c : '#2B2B30'; a.h = (now - a.date) / H; a.isNew = a.date > prev; a.read = !!S.read[a.id]; });
    const day = arts.filter(a => a.h < 30);
    // Sujets : regroupement glouton par mots partagés
    const cl = [];
    day.forEach(a => {
      let best = null, bs = 0;
      cl.forEach(c => { const s = Math.max(...c.arts.map(x => shared(a.tk, x.tk))); if (s > bs) { bs = s; best = c; } });
      if (best && bs >= 2) best.arts.push(a); else cl.push({ arts: [a] });
    });
    const score = (c, before) => { const xs = before ? c.arts.filter(a => a.date <= before) : c.arts; const srcs = new Set(xs.map(a => a.s)); return xs.length ? srcs.size * 3 + xs.length - Math.min(...xs.map(a => a.h)) * 0.15 : -1; };
    cl.forEach(c => { c.srcs = [...new Set(c.arts.map(a => a.s))]; c.score = score(c); c.pscore = score(c, prev); c.lead = c.arts.find(a => a.img) || c.arts[0]; c.newN = c.arts.filter(a => a.isNew).length; });
    const ranked = cl.slice().sort((a, b) => b.score - a.score);
    const pranked = cl.filter(c => c.pscore >= 0).sort((a, b) => b.pscore - a.pscore);
    const top = ranked.slice(0, 5).map((c, i) => { const pi = pranked.indexOf(c); return { c, a: c.lead, rank: i + 1, n: c.srcs.length, newN: c.newN, move: pi < 0 || pi > 9 ? 'new' : pi - i }; });
    const heroC = top[0] ? top[0].c : null, hero = heroC ? heroC.lead : arts[0];
    // À explorer (sujet principal)
    const fil = heroC ? heroC.arts.slice().sort((a, b) => a.date - b.date) : [];
    const dis = heroC ? heroC.srcs.map(s => heroC.arts.find(a => a.s === s)).slice(0, 4) : [];
    let cit = null;
    if (heroC) for (const a of heroC.arts) { const m = (a.t + ' ' + (a.d || '')).match(/[«“"]\s?([^»”"]{12,120})\s?[»”"]/); if (m) { cit = { q: m[1].trim(), a }; break; } }
    // Veilles
    const veilles = VEILLES.map(v => { const xs = day.filter(a => v.re.test(a.t + ' ' + (a.d || ''))); return { id: v.id, title: v.title, arts: xs, n: xs.length, newN: xs.filter(a => a.isNew).length, last: xs[0] || null }; }).sort((a, b) => b.newN - a.newN || b.n - a.n);
    // Journée : 6 h → maintenant
    const d0 = new Date(); d0.setHours(6, 0, 0, 0); const t0 = Math.min(+d0, now - 4 * H), span = now - t0, NB = 18;
    const bins = Array.from({ length: NB }, (_, i) => ({ i, n: 0, from: t0 + span * i / NB, to: t0 + span * (i + 1) / NB }));
    day.forEach(a => { if (a.date >= t0) bins[Math.min(NB - 1, Math.floor((a.date - t0) / span * NB))].n++; });
    const mx = Math.max(1, ...bins.map(b => b.n));
    bins.forEach(b => { b.v = b.n / mx; b.after = b.from >= prev; });
    const vis = visits.today.filter(t => t < now - 60e3 && t >= t0).map(t => ({ t, x: (t - t0) / span }));
    const fresh = arts.filter(a => a.isNew);
    // Pour vous
    const inTop = new Set(); top.slice(0, 4).forEach(t => t.c.arts.forEach(a => inTop.add(a.id)));
    const pvBase = arts.filter(a => !inTop.has(a.id) && a.h < 30);
    const pv = pvBase.filter(a => a.img).concat(pvBase.filter(a => !a.img)).slice(0, 6).map(a => { const v = VEILLES.find(v => v.re.test(a.t + ' ' + (a.d || ''))); return { a, why: v ? 'Dans votre veille ' + v.title : 'Parce que vous lisez ' + a.src }; });
    // Surprise : change à chaque passage
    const kinds = [
      () => { const xs = arts.filter(a => RARE.includes(a.s) && !inTop.has(a.id)); const a = xs[S.rr2 % Math.max(1, xs.length)] || xs[0]; return a && { k: 'loin', label: 'Hors de vos habitudes', line: 'Une source que vous ouvrez rarement : ' + a.src + '.', a }; },
      () => { const xs = arts.filter(a => !inTop.has(a.id)).sort((p, q) => (q.body || '').length - (p.body || '').length); const a = xs[S.rr2 % Math.max(1, Math.min(4, xs.length))]; return a && { k: 'long', label: 'Le long format', line: 'Le texte le plus fouillé de vos sources aujourd’hui.', a }; },
      () => { const xs = cl.filter(c => c.arts.length === 1 && c.arts[0].h > 4).map(c => c.arts[0]); const a = xs[S.rr2 % Math.max(1, xs.length)]; return a && { k: 'calme', label: 'Passé inaperçu', line: 'Une seule source en a parlé, il y a ' + Math.round(a.h) + ' h.', a }; }
    ];
    S.rr2 = S.rr2 || 0;
    const sur = kinds[S.rr]() || kinds[(S.rr + 1) % 3]() || kinds[(S.rr + 2) % 3]();
    // Édition
    const hr = new Date().getHours();
    const edName = hr < 11 ? 'Édition du matin' : hr < 17 ? 'Édition de midi' : 'Édition du soir';
    const nx = new Date(); if (hr < 11) nx.setHours(12, 30, 0, 0); else if (hr < 17) nx.setHours(18, 0, 0, 0); else { nx.setDate(nx.getDate() + 1); nx.setHours(6, 30, 0, 0); }
    const edIds = [hero && hero.id].concat(top.slice(1, 5).map(t => t.a.id), pv.slice(0, 5).map(p => p.a.id)).filter(Boolean).slice(0, 10);
    const arrival = S.arrivals.length ? S.arrivals[S.arrivals.length - 1] : null;
    return {
      now, real: S.real, loading: S.loading, prev, visitsToday: visits.today.length, visits: vis,
      arts, fresh, hero, heroC, top, fil, dis, cit, veilles, bins, t0, pv, sur, wx: S.wx,
      ed: { name: edName, ids: edIds, read: edIds.filter(id => S.read[id]).length, next: +nx },
      arrival, arrivals: S.arrivals.slice(),
      srcN: Object.keys(SRC).length, srcOk: S.ok, srcFail: S.fail, syncAt: S.syncAt, own: S.own, refreshing: S.refreshing, honest: S.honest
    };
  }

  function useDemo() {
    if (S.real || S.pool.length) return;
    S.pool = demoPool();
    if (!S.honest) { S.reserve = [S.pool.find(a => a.id === 'd23'), S.pool.find(a => a.id === 'd24')]; S.pool = S.pool.filter(a => !S.reserve.includes(a)); S.reserve.forEach((a, i) => { a.date = Date.now() + (i + 1) * 9e4; }); }
    emit();
  }
  function load() {
    if (S.started) return; S.started = true;
    try { const m = typeof window.CarnetPageSrc === 'function' && window.CarnetPageSrc(); if (m) { Object.keys(SRC).forEach(k => delete SRC[k]); Object.assign(SRC, m); RARE.length = 0; S.own = true; } } catch (e) {}
    if (!S.honest) S.timers.push(setTimeout(useDemo, 9000));
    const E = window.CarnetEngine;
    if (E && E.loadFeed) {
      const keys = Object.keys(SRC); let done = 0; const got = [];
      keys.forEach(k => E.loadFeed(SRC[k].u, { max: 25 }).then(r => { if (r && r.items && r.items.length) S.ok++; else S.fail++; ((r && r.items) || []).forEach(it => { if (it.t && !it.audio) got.push({ id: k + '-' + it.id, s: k, t: it.t, d: it.d, t0: it.t0, d0: it.d0, lg: it.lg, body: it.body, img: it.img, link: it.link, date: it.date, author: it.author || '' }); }); })
        .catch(() => { S.fail++; }).then(() => { done++; if (done === keys.length || (done >= 5 && got.length > 40 && !S.real)) swap(got, done === keys.length); }));
    } else { S.loading = false; useDemo(); }
    fetch('https://api.open-meteo.com/v1/forecast?latitude=48.857&longitude=2.352&current=temperature_2m,weather_code&timezone=Europe%2FParis')
      .then(r => r.json()).then(j => { const c = j && j.current; if (!c) return; const w = c.weather_code; S.wx = { t: Math.round(c.temperature_2m) + '°', l: w === 0 ? 'Dégagé' : w < 4 ? 'Nuageux' : w < 50 ? 'Brume' : w < 70 ? 'Pluie' : w < 80 ? 'Neige' : 'Averses', ico: w === 0 ? 'clear_day' : w < 4 ? 'partly_cloudy_day' : w < 50 ? 'foggy' : w < 80 ? 'rainy' : 'thunderstorm' }; emit(); }).catch(() => {});
    if (!S.honest) S.timers.push(setTimeout(release, 22e3), setTimeout(release, 70e3));
    S.timers.push(setInterval(() => { if (S.pool.length) emit(); }, 30e3));
  }
  function swap(got, final) {
    if (got.length >= 12) {
      const seen = new Set(), xs = got.filter(a => { const k = norm(a.t); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.date - a.date);
      const now = Date.now(), hold = S.honest ? 0 : 2; S.reserve = xs.slice(0, hold).map((a, i) => Object.assign(a, { date: now + (i + 1) * 9e4 })); S.pool = xs.slice(hold); S.real = true; S.arrivals = [];
    }
    if (final) { S.loading = false; S.syncAt = Date.now(); }
    if (!S.real && final) { useDemo(); return; }
    if (S.pool.length) emit();
  }
  function release() { if (!S.pool.length) { S.timers.push(setTimeout(release, 8000)); return; } const a = S.reserve.shift(); if (!a) return; a.date = Date.now(); a.tk = null; S.pool.push(a); S.arrivals.push({ id: a.id, at: Date.now() }); emit(); }

  window.addEventListener('carnet-traduit', () => { const T = window.CarnetTraduction; if (!T || !S.pool.length) return; let ch = false; S.pool.forEach(x => { if (T.apply(x)) { x.tk = null; ch = true; } }); if (ch) emit(); });
  window.CarnetAccueil = {
    SRC,
    sub(f) { S.subs.add(f); if (S.model) f(S.model); else load(); return () => S.subs.delete(f); },
    get() { return S.model; },
    setOpts(o) { if (o && o.honest) S.honest = true; },
    refresh() {
      const E = window.CarnetEngine; if (!E || !E.loadFeed || S.refreshing || S.loading) return Promise.resolve(0);
      S.refreshing = true; if (S.pool.length) emit();
      const have = new Set(S.pool.map(a => a.id)), seenT = new Set(S.pool.map(a => norm(a.t))), since = (S.syncAt || Date.now()) - 30 * M, now = Date.now(), got = [];
      let n = 0, ok = 0, fail = 0;
      return Promise.all(Object.keys(SRC).map(k => E.loadFeed(SRC[k].u, { max: 25, force: true }).then(r => {
        const xs = (r && r.items) || []; if (xs.length) ok++; else fail++;
        xs.forEach(it => { const id = k + '-' + it.id, nt = norm(it.t); if (!it.t || it.audio || have.has(id) || seenT.has(nt)) return; have.add(id); seenT.add(nt);
          got.push({ id, s: k, t: it.t, d: it.d, t0: it.t0, d0: it.d0, lg: it.lg, body: it.body, img: it.img, link: it.link, date: it.date, author: it.author || '' }); });
      }).catch(() => { fail++; }))).then(() => {
        if (!S.real) { if (got.length >= 12) { S.pool = []; swap(got, true); } }
        else got.forEach(a => { S.pool.push(a); if (a.date > since) { S.arrivals.push({ id: a.id, at: now }); n++; } });
        S.ok = ok; S.fail = fail; S.syncAt = Date.now(); S.refreshing = false; if (S.pool.length) emit(); return n;
      });
    },
    markRead(id) { S.read[id] = Date.now(); LSS('carnet-accueil-read-v1', S.read); emit(); },
    reroll() { S.rr2 = (S.rr2 || 0) + 1; if (S.rr2 % 2 === 0) S.rr = (S.rr + 1) % 3; emit(); },
    resetVisit() { LSS('carnet-accueil-visits-v1', []); },
    ago(a) { const m = Math.max(0, Math.round((Date.now() - a.date) / M)); return m < 1 ? 'à l’instant' : m < 60 ? m + ' min' : Math.round(m / 60) + ' h'; },
    hm(t) { const d = new Date(t); return d.getHours() + ' h ' + String(d.getMinutes()).padStart(2, '0'); },
    hmc(t) { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
    bg(a) { return a && a.img ? 'center/cover no-repeat url("' + String(a.img).replace(/"/g, '%22') + '")' : 'repeating-linear-gradient(135deg,var(--stripe-a) 0 10px,var(--stripe-b) 10px 20px)'; },
    logo(a) { const d = (a && SRC[a.s] && SRC[a.s].u.match(/https?:\/\/(?:www\.|feeds\.)?([^/]+)/)) || []; return d[1] ? 'center/cover url("https://www.google.com/s2/favicons?sz=64&domain=' + d[1] + '"), ' + a.c : (a ? a.c : '#2B2B30'); }
  };
})();
