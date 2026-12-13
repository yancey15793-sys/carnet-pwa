/* Carnet — scores (v49, classements et calendriers v52 ; autres sports, F1, tennis, joueurs, agenda v54). Résultats des équipes suivies : NBA, Premier League, Liga, Serie A, Bundesliga, Ligue 1, Ligue des champions.
   Source : l'API publique (non documentée) d'ESPN, appelée directement (CORS ouvert). Tout est remis en français ici.
   window.CarnetScores : LEAGUES, teams(lg), day(lg, ymd), games(list, opts), find(key), arts(game, A), name(team). */
(function () {
  if (window.CarnetScores) return;
  const B = 'https://site.api.espn.com/apis/site/v2/sports/';
  const LEAGUES = [
    { k: 'nba', p: 'basketball/nba', n: 'NBA', sp: 'b' },
    { k: 'fra.1', p: 'soccer/fra.1', n: 'Ligue 1', sp: 's' },
    { k: 'eng.1', p: 'soccer/eng.1', n: 'Premier League', sp: 's' },
    { k: 'esp.1', p: 'soccer/esp.1', n: 'Liga', sp: 's' },
    { k: 'ita.1', p: 'soccer/ita.1', n: 'Serie A', sp: 's' },
    { k: 'ger.1', p: 'soccer/ger.1', n: 'Bundesliga', sp: 's' },
    { k: 'uefa.champions', p: 'soccer/uefa.champions', n: 'Ligue des champions', sp: 's' },
    // v53 : autres compétitions. Coupes nationales et européennes lues automatiquement pour les équipes suivies (pick: false = pas dans le choix d'équipes).
    { k: 'uefa.europa', p: 'soccer/uefa.europa', n: 'Ligue Europa', sp: 's', eu: 1 },
    { k: 'uefa.europa.conf', p: 'soccer/uefa.europa.conf', n: 'Ligue Conférence', sp: 's', eu: 1 },
    { k: 'fra.2', p: 'soccer/fra.2', n: 'Ligue 2', sp: 's' },
    { k: 'fra.coupe_de_france', p: 'soccer/fra.coupe_de_france', n: 'Coupe de France', sp: 's', pick: false },
    { k: 'eng.fa', p: 'soccer/eng.fa', n: 'FA Cup', sp: 's', pick: false },
    { k: 'eng.league_cup', p: 'soccer/eng.league_cup', n: 'Carabao Cup', sp: 's', pick: false },
    { k: 'esp.copa_del_rey', p: 'soccer/esp.copa_del_rey', n: 'Coupe du Roi', sp: 's', pick: false },
    { k: 'ita.coppa_italia', p: 'soccer/ita.coppa_italia', n: 'Coupe d’Italie', sp: 's', pick: false },
    { k: 'ger.dfb_pokal', p: 'soccer/ger.dfb_pokal', n: 'Coupe d’Allemagne', sp: 's', pick: false },
    // v54 : autres sports. sp : b basket, s football, h hockey, f football américain, r rugby, m Formule 1, t tennis. solo = pas d'équipes (ligue favorite seulement).
    { k: 'rug.top14', p: 'rugby/270559', n: 'Top 14', sp: 'r' },
    { k: 'rug.6n', p: 'rugby/180659', n: 'Six Nations', sp: 'r' },
    { k: 'rug.cc', p: 'rugby/271937', n: 'Champions Cup', sp: 'r', pick: false },
    { k: 'nfl', p: 'football/nfl', n: 'NFL', sp: 'f' },
    { k: 'nhl', p: 'hockey/nhl', n: 'NHL', sp: 'h' },
    { k: 'f1', p: 'racing/f1', n: 'Formule 1', sp: 'm', solo: 1 },
    { k: 'atp', p: 'tennis/atp', n: 'Tennis · ATP', sp: 't', solo: 1 },
    { k: 'wta', p: 'tennis/wta', n: 'Tennis · WTA', sp: 't', solo: 1 }
  ];
  // Sports américains : visiteur d'abord, périodes chronométrées.
  const US = { b: 1, h: 1, f: 1 }, SPN = { b: 'Basket', s: 'Football', h: 'Hockey', f: 'Football américain', r: 'Rugby', m: 'Formule 1', t: 'Tennis' };
  // Compétitions lues en plus pour une équipe de football : coupes européennes et coupes de son pays.
  const EU = ['uefa.champions', 'uefa.europa', 'uefa.europa.conf'];
  const CUPS = { 'fra.1': ['fra.coupe_de_france'], 'fra.2': ['fra.coupe_de_france'], 'eng.1': ['eng.fa', 'eng.league_cup'], 'esp.1': ['esp.copa_del_rey'], 'ita.1': ['ita.coppa_italia'], 'ger.1': ['ger.dfb_pokal'] };
  const extra = (t) => t.sp === 's' ? EU.concat(CUPS[t.lg] || []) : t.sp === 'r' && t.lg === 'rug.top14' ? ['rug.cc'] : [];
  const LG = {}; LEAGUES.forEach(l => { LG[l.k] = l; });
  const TK = 'carnet-sport-teams-v1';

  // Noms français (affichage) et autres façons de les écrire dans la presse (recherche des articles).
  const FR = {
    'Barcelona': 'FC Barcelone', 'Internazionale': 'Inter Milan', 'Sevilla': 'FC Séville', 'Atlético Madrid': 'Atlético de Madrid', 'Valencia': 'Valence CF',
    'Athletic Club': 'Athletic Bilbao', 'Deportivo': 'La Corogne', 'Hamburg SV': 'Hambourg', 'FC Cologne': 'FC Cologne', 'Sporting CP': 'Sporting Portugal',
    'Bayern Munich': 'Bayern Munich', 'Napoli': 'Naples', 'AEK Athens': 'AEK Athènes', 'Slavia Prague': 'Slavia Prague', 'Le Havre AC': 'Le Havre',
    'Stade Francais Paris': 'Stade Français', 'Montpellier Herault': 'Montpellier', 'Bordeaux Begles': 'Bordeaux-Bègles', 'Clermont Auvergne': 'Clermont', 'Castres Olympique': 'Castres',
    'England': 'Angleterre', 'Ireland': 'Irlande', 'Scotland': 'Écosse', 'Wales': 'Pays de Galles', 'Italy': 'Italie'
  };
  // Abréviations du rugby (celles d'ESPN se répètent : STA pour trois clubs).
  const RAB = { 'Stade Toulousain': 'ST', 'Stade Français': 'SF', 'Racing 92': 'R92', 'La Rochelle': 'LR', 'Bordeaux-Bègles': 'UBB', 'Clermont': 'ASM', 'Montpellier': 'MHR', 'Perpignan': 'USAP', 'Pau': 'PAU', 'Toulon': 'RCT', 'Lyon': 'LOU', 'Castres': 'CO', 'Bayonne': 'AB', 'Oyonnax': 'OYO', 'France': 'FRA', 'Angleterre': 'ANG', 'Irlande': 'IRL', 'Écosse': 'ECO', 'Pays de Galles': 'GAL', 'Italie': 'ITA' };
  const AKA = {
    'Paris Saint-Germain': ['psg', 'paris sg', 'paris saint germain'], 'Marseille': ['om', 'olympique de marseille'], 'Lyon': ['ol', 'olympique lyonnais'],
    'AS Monaco': ['asm', 'monaco'], 'Lille': ['losc'], 'Lens': ['rc lens', 'racing club de lens'], 'Stade Rennais': ['rennes', 'stade rennais'], 'Nice': ['ogc nice'],
    'Barcelona': ['barca', 'barcelone', 'fc barcelone'], 'Real Madrid': ['real madrid', 'merengue'], 'Atlético Madrid': ['atletico', 'atletico madrid', 'atletico de madrid'],
    'Bayern Munich': ['bayern', 'bayern munich'], 'Borussia Dortmund': ['dortmund', 'bvb'], 'Bayer Leverkusen': ['leverkusen'],
    'Internazionale': ['inter', 'inter milan'], 'AC Milan': ['ac milan'], 'Juventus': ['juventus', 'juve'], 'Napoli': ['naples', 'napoli'],
    'Manchester City': ['manchester city', 'man city'], 'Manchester United': ['manchester united', 'man utd', 'man united'], 'Tottenham Hotspur': ['tottenham', 'spurs'],
    'Arsenal': ['arsenal', 'gunners'], 'Liverpool': ['liverpool', 'reds'], 'Chelsea': ['chelsea'], 'Newcastle United': ['newcastle'],
    'Stade Toulousain': ['stade toulousain'], 'Stade Francais Paris': ['stade francais'], 'Racing 92': ['racing 92'], 'Bordeaux Begles': ['ubb', 'bordeaux begles'], 'Clermont Auvergne': ['asm clermont', 'clermont auvergne'],
    'Toulon': ['rct', 'rc toulon'], 'Perpignan': ['usap'], 'Pau': ['section paloise'], 'Lyon': ['lou rugby'], 'Montpellier Herault': ['mhr'], 'Castres Olympique': ['castres olympique'], 'Bayonne': ['aviron bayonnais']
  };
  // Mots qui disent « c'est du sport » quand le nom seul est un mot courant (Nice, Lens, Heat, Jazz…).
  const CTX = {
    b: [' nba ', ' basket', ' playoffs ', ' panier', ' rebonds ', ' passes decisives ', ' wembanyama '],
    s: [' foot', ' ligue 1 ', ' ligue des champions ', ' champions league ', ' premier league ', ' liga ', ' serie a ', ' bundesliga ', ' match ', ' but ', ' buts ', ' entraineur ', ' mercato ', ' penalty ', ' attaquant ', ' gardien ', ' victoire ', ' defaite ', ' nul ']
    , h: [' nhl ', ' hockey', ' lnh ', ' palet ', ' patinoire '],
    f: [' nfl ', ' football americain', ' super bowl ', ' touchdown', ' quarterback', ' quart arriere '],
    r: [' rugby', ' top 14 ', ' xv de france ', ' essai ', ' essais ', ' champions cup ', ' six nations ', ' tournoi des six nations ', ' melee ', ' ovalie ', ' talonneur ', ' pilier ']
  };

  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const nz = (s) => ' ' + fold(s).toLowerCase().replace(/[^a-z0-9œ]+/g, ' ').trim() + ' ';
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  const hm = (t) => { const d = new Date(t), m = d.getMinutes(); return d.getHours() + ' h' + (m ? ' ' + pad(m) : ''); };
  const LS = { g: (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, s: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const name = (t) => FR[t.full || t.displayName] || t.full || t.displayName || t.name || '';
  const short = (t) => { const f = t.full || t.displayName || ''; if (FR[f] && FR[f].length <= 16) return FR[f]; return t.short || t.shortDisplayName || f; };

  // ESPN d'abord en direct ; en cas d'échec, par le relais de Carnet (relais/relais.js, il accepte toute adresse publique).
  // Une fois le relais nécessaire, il est utilisé d'emblée pendant 6 h (puis le direct est retenté). Dernière erreur dans CarnetScores.lastErr.
  const RELAIS = 'https://carnet-relais.yancey15793.workers.dev/?url={url}', VK = 'carnet-sport-via-v1';
  const api = { lastErr: '' };
  const why = (e) => String((e && (e.message || e.name)) || e || 'erreur').slice(0, 80);
  async function json(r, via) { const st = +(r.headers.get('x-carnet-status') || r.status); if (!r.ok || st >= 400) throw new Error('HTTP ' + st); const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error('réponse illisible (' + t.slice(0, 30).replace(/\s+/g, ' ') + ')'); } }
  async function get(u) {
    const v = LS.g(VK, null), viaR = v && v.r && Date.now() - v.at < 6 * 36e5; let e1 = null;
    if (!viaR) { try { const j = await json(await fetch(u, { cache: 'no-store' }), 'direct'); return j; } catch (e) { e1 = e; } }
    let P = ''; try { P = (window.CarnetEngine && window.CarnetEngine.getProxy && window.CarnetEngine.getProxy()) || ''; } catch (e) {}
    if (!P || /\/v1\/?$/.test(P)) P = RELAIS;
    try {
      const j = await json(await fetch(P.includes('{url}') ? P.replace('{url}', encodeURIComponent(u)) : P + encodeURIComponent(u), { cache: 'no-store' }), 'relais');
      if (!viaR) LS.s(VK, { r: 1, at: Date.now() }); return j;
    } catch (e2) { api.lastErr = (e1 ? 'direct : ' + why(e1) + ' · ' : '') + 'relais : ' + why(e2); if (viaR) LS.s(VK, null); throw e2; }
  }

  // Équipes d'une compétition (cache 7 jours).
  const tMem = {};
  async function teams(lg) {
    const L = LG[lg]; if (!L) return [];
    const all = LS.g(TK, {}), c = all[lg];
    if (c && Date.now() - c.at < 7 * 864e5 && c.list && c.list.length) return c.list;
    if (tMem[lg]) return tMem[lg];
    return (tMem[lg] = get(B + L.p + '/teams').then(j => {
      const T = (((j.sports || [])[0] || {}).leagues || [])[0];
      const list = ((T && T.teams) || []).map(x => x.team).filter(Boolean).map(t => ({ lg, sp: L.sp, id: String(t.id), full: t.displayName, short: t.shortDisplayName, abbr: t.abbreviation, logo: ((t.logos || [])[0] || {}).href || '', color: t.color || '' }))
        .map(t => { const fr = name(t); return { ...t, fr, sh: short(t), abbr: L.sp === 'r' ? RAB[fr] || fold(fr).slice(0, 3).toUpperCase() : t.abbr }; }).sort((a, b) => fold(a.fr).localeCompare(fold(b.fr)));
      const a2 = LS.g(TK, {}); a2[lg] = { at: Date.now(), list }; LS.s(TK, a2); tMem[lg] = null; return list;
    }).catch(e => { tMem[lg] = null; if (c && c.list) return c.list; throw e; }));
  }

  // Statut en français.
  function status(ev, sp) {
    const s = ev.status || {}, ty = s.type || {}, st = ty.state || 'pre', nm = ty.name || '', p = s.period | 0, t = +new Date(ev.date);
    if (/POSTPONED/.test(nm)) return { st: 'off', txt: 'Reporté' };
    if (/CANCELED|CANCELLED|ABANDONED/.test(nm)) return { st: 'off', txt: 'Annulé' };
    if (st === 'pre') {
      const d0 = new Date(); d0.setHours(0, 0, 0, 0); const dd = Math.floor((t - +d0) / 864e5);
      const day = dd === 0 ? 'Aujourd’hui' : dd === 1 ? 'Demain' : dd === -1 ? 'Hier' : new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      return { st, txt: hm(t), day };
    }
    if (st === 'in') {
      if (/HALFTIME/.test(nm)) return { st, txt: 'Mi-temps' };
      if (sp === 'b' || sp === 'f') { if (/END_PERIOD/.test(nm)) return { st, txt: 'Fin ' + (p > 4 ? 'prol.' : 'QT' + p) }; return { st, txt: (p > 4 ? 'Prol.' + (sp === 'b' && p > 5 ? ' ' + (p - 4) : '') : 'QT' + p) + ' · ' + (s.displayClock || '') }; }
      if (sp === 'h') { if (p >= 5 || /SHOOTOUT/.test(nm)) return { st, txt: 'Tirs au but' }; if (/END_PERIOD|INTERMISSION/.test(nm)) return { st, txt: p >= 4 ? 'Fin prol.' : 'Pause · après P' + p }; return { st, txt: (p >= 4 ? 'Prol.' : 'P' + p) + ' · ' + (s.displayClock || '') }; }
      if (/SHOOTOUT/.test(nm)) return { st, txt: 'Tirs au but' };
      return { st, txt: String(s.displayClock || ty.shortDetail || '').replace(/'/g, '’') };
    }
    let x = ''; if ((sp === 'b' || sp === 'f') && p > 4) x = ' · prol.'; else if (sp === 'h' && p >= 5) x = ' · t.a.b.'; else if (sp === 'h' && p === 4) x = ' · prol.'; else if (/PEN|SHOOTOUT/.test(nm) || /pen/i.test(ty.shortDetail || '')) x = ' · t.a.b.'; else if (/AET|EXTRA/.test(nm) || /AET/.test(ty.shortDetail || '')) x = ' · a.p.';
    return { st: 'post', txt: 'Terminé' + x };
  }

  const LEAD = { points: 'Points', rebounds: 'Rebonds', assists: 'Passes déc.' };
  function norm(ev, lg) {
    const L = LG[lg], c = (ev.competitions || [])[0] || {}, S = status(ev, L.sp);
    const side = (x) => { const t = x.team || {}, o = { id: String(t.id), full: t.displayName, short: t.shortDisplayName, abbr: t.abbreviation, logo: t.logo || '', color: t.color || '' };
      if (L.sp === 'r') o.abbr = RAB[name(o)] || fold(name(o)).slice(0, 3).toUpperCase();
      return { ...o, fr: name(o), sh: short(o), score: x.score != null && x.score !== '' && S.st !== 'pre' ? String(x.score) : '', win: !!x.winner, rec: ((x.records || [])[0] || {}).summary || '', lines: (x.linescores || []).map(l => l.value != null ? Math.round(l.value) : l.displayValue),
        lead: (Array.isArray(x.leaders) ? x.leaders : []).filter(l => LEAD[l.name] && l.leaders && l.leaders[0]).map(l => ({ cat: LEAD[l.name], who: (l.leaders[0].athlete || {}).displayName || '', v: l.leaders[0].displayValue || '' })), sh_: x.shootoutScore };
    };
    const cs = c.competitors || [], H = side(cs.find(x => x.homeAway === 'home') || cs[0] || {}), Aw = side(cs.find(x => x.homeAway === 'away') || cs[1] || {});
    const ev2 = (c.details || []).map(d => { const ty = (d.type || {}).text || '', goal = !!d.scoringPlay, red = /Red/.test(ty), yel = /Yellow/.test(ty);
      if (!goal && !red && !yel) return null; const who = (d.athletesInvolved || []).map(a => a.displayName || a.shortName).filter(Boolean)[0] || '';
      return { min: String((d.clock || {}).displayValue || '').replace(/'/g, '’'), side: String((d.team || {}).id) === H.id ? 'h' : 'a', kind: goal ? 'but' : red ? 'rouge' : 'jaune', who, x: goal ? (d.penaltyKick ? 'sp' : d.ownGoal ? 'csc' : '') : '' };
    }).filter(Boolean);
    return { key: lg + ':' + ev.id, lg, lgN: L.n, sp: L.sp, id: String(ev.id), t: +new Date(ev.date), st: S.st, txt: S.txt, day: S.day || '', home: H, away: Aw, venue: ((c.venue || {}).fullName) || '', city: (((c.venue || {}).address || {}).city) || '', ev: ev2, note: ((c.notes || [])[0] || {}).headline || '' };
  }

  // Une journée d'une compétition (cache mémoire 60 s, 20 s si un match est en cours).
  const dMem = {};
  async function day(lg, d) {
    const L = LG[lg]; if (!L) return []; const k = lg + '|' + d, m = dMem[k];
    if (m && (m.p || Date.now() - m.at < (m.live ? 20e3 : m.done ? 10 * 6e4 : 60e3))) return m.p || m.list;
    const p = get(B + L.p + '/scoreboard?dates=' + d).then(j => { let list; try { list = (j.events || []).map(e => norm(e, lg)); } catch (e) { api.lastErr = 'lecture : ' + why(e); throw e; } dMem[k] = { at: Date.now(), list, live: list.some(g => g.st === 'in'), done: list.every(g => g.st === 'post' || g.st === 'off') && d < ymd(new Date()) }; return list; })
      .catch(e => { if (m && m.list) { dMem[k] = { ...m, at: Date.now() }; return m.list; } delete dMem[k]; throw e; });
    dMem[k] = { ...(m || {}), p }; return p;
  }

  // Matchs des équipes suivies, de hier matin à demain soir. list = [{ lg, sp, id }].
  async function games(list, o) {
    o = o || {}; const now = Date.now(), from = now - (o.back || 36) * 36e5, to = now + (o.ahead || 20) * 36e5;
    const want = new Set((list || []).map(t => t.sp + ':' + t.id)), lgs = new Set(), favs = new Set((o.leagues || []).filter(k => LG[k] && !LG[k].solo));
    (list || []).forEach(t => { lgs.add(t.lg); extra(t).forEach(k => lgs.add(k)); }); favs.forEach(k => lgs.add(k));
    if (!lgs.size) return { list: [], err: false };
    const days = []; for (let t = from; t <= to + 864e5; t += 864e5) { const d = ymd(new Date(t)); if (!days.includes(d)) days.push(d); }
    // ESPN range les journées sur l'heure de New York : la veille couvre les matchs NBA de la nuit.
    const dd = [ymd(new Date(from - 864e5)), ...days];
    let err = 0, n = 0; const seen = {}, out = [];
    await Promise.all([...lgs].flatMap(lg => dd.map(d => day(lg, d).then(gs => { n++; gs.forEach(g => { if (seen[g.key]) return; if (!favs.has(g.lg) && !want.has(g.sp + ':' + g.home.id) && !want.has(g.sp + ':' + g.away.id)) return; if (g.t < from || g.t > to) return; seen[g.key] = 1; out.push(g); }); }).catch(() => { err++; }))));
    out.sort((a, b) => (a.st === 'in' ? 0 : 1) - (b.st === 'in' ? 0 : 1) || b.t - a.t);
    return { list: out, err: err > 0 && !n };
  }

  // Retrouve un match déjà chargé (et le recharge).
  async function find(key) {
    const [lg, id] = String(key).split(':'); if (!LG[lg]) return null;
    for (const k in dMem) { const m = dMem[k]; if (k.startsWith(lg + '|') && m.list) { const g = m.list.find(x => x.id === id); if (g) { const d = k.split('|')[1]; const fr = await day(lg, d).catch(() => m.list); return fr.find(x => x.id === id) || g; } } }
    try { const j = await get(B + LG[lg].p + '/summary?event=' + id), h = j.header || {}; const c = (h.competitions || [])[0]; if (!c) return null; return norm({ id, date: c.date, status: c.status, competitions: [c] }, lg); } catch (e) { return null; }
  }

  // Motifs de recherche d'une équipe : forts (le nom ne désigne que le club) et faibles (mot courant ou nom de ville).
  // Surnoms NBA qui sont aussi des mots courants : ils ont besoin d'un indice (l'autre équipe, « NBA », « basket »…).
  const AMB = ['heat', 'jazz', 'magic', 'thunder', 'kings', 'nets', 'bulls', 'suns', 'spurs', 'hawks', 'bucks', 'wizards', 'rockets', 'warriors', 'pistons', 'pacers', 'clippers'];
  function pats(t, sp) {
    const full = t.full || '', strong = new Set(), weak = new Set();
    (AKA[full] || []).forEach(s => strong.add(nz(s)));
    [full, t.fr].forEach(s => { if (!s) return; const z = nz(s); if (z.trim().split(' ').length >= 2) strong.add(z); else weak.add(z); });
    [t.short, t.sh].forEach(s => { if (s) weak.add(nz(s)); });
    if (t.abbr && t.abbr.length >= 3 && /^[A-Z]+$/.test(t.abbr) && !/^(LYO|NIC|LEN|MIA|BOS|PHI|ATL|DAL|DEN|SAC|POR|UTA|MIN|MIL|IND|DET|CHI|CHA|CLE|HOU|LAL|LAC|MEM|NOP|NYK|BKN|OKC|ORL|PHX|SAS|TOR|WAS|GSW)$/.test(t.abbr)) weak.add(nz(t.abbr));
    if ((sp === 'h' || sp === 'f') && t.short) { weak.add(nz(t.short)); const city = full.slice(0, Math.max(0, full.length - t.short.length)).trim(); if (city) weak.add(nz(city)); strong.delete(nz(t.short)); }
    if (sp === 'b' && t.short) { const sh = nz(t.short); if (!AMB.includes(sh.trim())) strong.add(sh); const city = full.slice(0, Math.max(0, full.length - t.short.length)).trim(); if (city) weak.add(nz(city)); }
    strong.forEach(s => weak.delete(s));
    return { strong: [...strong].filter(s => s.trim().length >= 2), weak: [...weak].filter(s => s.trim().length >= 3) };
  }

  // Articles du lecteur sur ce match : fenêtre de 2 jours autour du coup d'envoi, classés par pertinence.
  function arts(g, A, o) {
    o = o || {}; const now = Date.now(), ph = pats(g.home, g.sp), pa = pats(g.away, g.sp), ctx = CTX[g.sp] || [], out = [];
    const hit = (z, L) => L.some(p => z.includes(p));
    (A || []).forEach(a => {
      if (!a || !a.t) return; const at = now - (a.h || 0) * 36e5; if (at < g.t - 36 * 36e5 || at > g.t + 48 * 36e5) return;
      const zt = a._sz || (a._sz = nz(a.t)), zz = a._szz || (a._szz = nz(a.t + ' ' + (a.d || '')));
      const sH = hit(zz, ph.strong), sA = hit(zz, pa.strong), wH = sH || hit(zz, ph.weak), wA = sA || hit(zz, pa.weak), c = hit(zz, ctx);
      if (!(sH || sA || (wH && wA) || ((wH || wA) && c))) return;
      let sc = (sH ? 3 : wH ? 1 : 0) + (sA ? 3 : wA ? 1 : 0) + (wH && wA ? 3 : 0) + (c ? 1 : 0);
      if (hit(zt, ph.strong.concat(ph.weak)) || hit(zt, pa.strong.concat(pa.weak))) sc += 2;
      if (at > g.t) sc += 1;
      out.push({ a, sc, at });
    });
    out.sort((x, y) => y.sc - x.sc || y.at - x.at);
    return out.slice(0, o.max || 8).map(x => x.a);
  }

  // Classement d'une compétition (v52) : /apis/v2/…/standings (cache mémoire 10 min). NBA : conférences, triées par place en playoffs.
  const B2 = 'https://site.api.espn.com/apis/v2/sports/', sMem = {};
  const NOTE = [[/round of 16/i, 'Qualifiés pour les 8es'], [/knockout/i, 'Barrages'], [/champions league qual/i, 'Qualif. Ligue des champions'], [/champions league/i, 'Ligue des champions'],
    [/europa league qual/i, 'Qualif. Ligue Europa'], [/europa league/i, 'Ligue Europa'], [/conference league qual/i, 'Qualif. Ligue Conférence'], [/conference league/i, 'Ligue Conférence'],
    [/relegation play/i, 'Barrage de relégation'], [/relegation/i, 'Relégation'], [/eliminat/i, 'Éliminés']];
  const noteFr = (d) => { for (const [r, t] of NOTE) if (r.test(d || '')) return t; return d || ''; };
  const GRP = { 'Eastern Conference': 'Conférence Est', 'Western Conference': 'Conférence Ouest', 'League Phase': 'Phase de ligue', 'American Football Conference': 'AFC', 'National Football Conference': 'NFC', 'Driver Standings': 'Pilotes', 'Constructor Standings': 'Écuries' };
  async function standings(lg) {
    const L = LG[lg]; if (!L) return null; const m = sMem[lg];
    if (m && (m.p || Date.now() - m.at < 10 * 6e4)) return m.p || m.v;
    const p = get(B2 + L.p + '/standings').then(j => {
      const kids = j.children && j.children.length ? j.children : [j];
      const groups = kids.map(c => {
        const rows = (((c.standings || {}).entries) || []).map(e => {
          const t = e.team || e.athlete || {}, S = {}; (e.stats || []).forEach(x => { S[x.name] = x.displayValue != null ? x.displayValue : x.value; });
          const o = { id: String(t.id), full: t.displayName, short: t.shortDisplayName || t.shortName, abbr: t.abbreviation, logo: ((t.logos || [])[0] || {}).href || (t.flag || {}).href || '', color: t.color || '' };
          if (L.sp === 'r') o.abbr = RAB[name(o)] || o.abbr;
          return { ...o, fr: name(o), sh: short(o), rank: +(S.playoffSeed || S.rank || (e.note && e.note.rank) || 0), S, note: e.note ? { c: e.note.color || '', d: noteFr(e.note.description) } : null };
        }).sort((a, b) => (a.rank || 99) - (b.rank || 99));
        return { n: GRP[c.name] || String(c.name || '').replace(/^.*\d{4}(-\d{2})?\s*/, '') || L.n, rows };
      }).filter(g => g.rows.length);
      const v = { lg, sp: L.sp, groups, at: Date.now() }; sMem[lg] = { at: Date.now(), v }; return v;
    }).catch(e => { if (m && m.v) { sMem[lg] = { at: Date.now() - 9 * 6e4, v: m.v }; return m.v; } delete sMem[lg]; throw e; });
    sMem[lg] = { ...(m || {}), p }; return p;
  }

  // Calendrier d'une équipe (v52) : résultats et matchs à venir de son championnat (+ Ligue des champions pour le football).
  // /teams/{id}/schedule (résultats) et ?fixture=true (à venir). Cache mémoire 5 min (1 min si un match est en cours).
  const cMem = {};
  const fixC = (x) => ({ ...x, score: x.score && typeof x.score === 'object' ? (x.score.displayValue != null ? x.score.displayValue : x.score.value) : x.score, team: { ...(x.team || {}), logo: (x.team || {}).logo || (((x.team || {}).logos || [])[0] || {}).href || '' } });
  async function schedule(t) {
    const k = t.sp + ':' + t.id, m = cMem[k];
    if (m && (m.p || Date.now() - m.at < (m.live ? 6e4 : 5 * 6e4))) return m.p || m.list;
    if (t.sp === 'r') { const p = monthsAround([t.lg].concat(extra(t))).then(list => { list = list.filter(g => g.home.id === String(t.id) || g.away.id === String(t.id)); cMem[k] = { at: Date.now(), list, live: list.some(g => g.st === 'in') }; return list; })
      .catch(e => { if (m && m.list) { cMem[k] = { ...m, at: Date.now() }; return m.list; } delete cMem[k]; throw e; }); cMem[k] = { ...(m || {}), p }; return p; }
    const lgs = US[t.sp] ? [t.lg] : [t.lg].concat(extra(t)).filter((x, i, a) => LG[x] && a.indexOf(x) === i);
    const urls = []; lgs.forEach(lg => { const u = B + LG[lg].p + '/teams/' + t.id + '/schedule'; urls.push([lg, u]); if (t.sp === 's') urls.push([lg, u + '?fixture=true']); });
    const p = Promise.all(urls.map(([lg, u]) => get(u).then(j => (j.events || []).map(e => { try { return norm({ ...e, status: e.status || ((e.competitions || [])[0] || {}).status, competitions: (e.competitions || []).map(c => ({ ...c, competitors: (c.competitors || []).map(fixC) })) }, lg); } catch (er) { return null; } }).filter(Boolean)).catch(() => null)))
      .then(R => { if (R.every(r => r === null)) throw new Error(api.lastErr || 'calendrier indisponible'); const seen = {}, list = [];
        R.forEach(r => (r || []).forEach(g => { if (seen[g.key]) return; seen[g.key] = 1; list.push(g); })); list.sort((a, b) => a.t - b.t);
        cMem[k] = { at: Date.now(), list, live: list.some(g => g.st === 'in') }; return list; })
      .catch(e => { if (m && m.list) { cMem[k] = { ...m, at: Date.now() }; return m.list; } delete cMem[k]; throw e; });
    cMem[k] = { ...(m || {}), p }; return p;
  }

  // Match complet (quarts-temps, meilleurs joueurs, buts) : le tableau des scores de sa journée (ESPN la range à l'heure de New York).
  async function full(key, t) {
    const [lg, id] = String(key).split(':'); if (!LG[lg]) return null;
    const ny = (x) => { try { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(x)); return p.replace(/-/g, ''); } catch (e) { return ymd(new Date(x)); } };
    for (const d of [ny(t), ymd(new Date(t))].filter((x, i, a) => a.indexOf(x) === i)) { try { const g = (await day(lg, d)).find(x => x.id === id); if (g) return g; } catch (e) {} }
    return null;
  }

  // Articles récents sur une équipe (page de l'équipe) : mêmes règles que pour un match, sur les 3 derniers jours.
  function teamArts(t, A, o) {
    o = o || {}; const now = Date.now(), P = pats(t, t.sp), ctx = CTX[t.sp] || [], out = [], hit = (z, L) => L.some(p => z.includes(p));
    (A || []).forEach(a => {
      if (!a || !a.t || (a.h || 0) > (o.hours || 72)) return; const zt = a._sz || (a._sz = nz(a.t)), zz = a._szz || (a._szz = nz(a.t + ' ' + (a.d || '')));
      const s = hit(zz, P.strong), w = s || hit(zz, P.weak); if (!(s || (w && hit(zz, ctx)))) return;
      out.push({ a, sc: (s ? 3 : 1) + (hit(zt, P.strong.concat(P.weak)) ? 2 : 0), at: now - (a.h || 0) * 36e5 });
    });
    out.sort((x, y) => y.at - x.at || y.sc - x.sc); return out.slice(0, o.max || 6).map(x => x.a);
  }

  // Feuille de match et direct (v53) : /summary?event= (cache 20 s en direct, 10 min sinon).
  const SM = {}, num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const TSB = [['fieldGoalPct', 'Tirs réussis', '%'], ['threePointFieldGoalPct', 'À 3 points', '%'], ['freeThrowPct', 'Lancers francs', '%'], ['totalRebounds', 'Rebonds'], ['assists', 'Passes décisives'], ['steals', 'Interceptions'], ['blocks', 'Contres'], ['totalTurnovers', 'Balles perdues'], ['pointsInPaint', 'Points dans la raquette'], ['fastBreakPoints', 'Contre-attaque'], ['largestLead', 'Plus grande avance']];
  const TSS = [['possessionPct', 'Possession', '%'], ['totalShots', 'Tirs'], ['shotsOnTarget', 'Tirs cadrés'], ['wonCorners', 'Corners'], ['foulsCommitted', 'Fautes'], ['offsides', 'Hors-jeu'], ['yellowCards', 'Cartons jaunes'], ['redCards', 'Cartons rouges'], ['saves', 'Arrêts'], ['accuratePasses', 'Passes réussies'], ['passPct', 'Précision des passes', '%']];
  const TSH = [['shotsTotal', 'Tirs'], ['powerPlayGoals', 'Buts en supériorité'], ['powerPlayOpportunities', 'Supériorités'], ['faceoffPercent', 'Mises au jeu gagnées', '%'], ['hits', 'Mises en échec'], ['blockedShots', 'Tirs bloqués'], ['takeaways', 'Récupérations'], ['giveaways', 'Pertes de palet'], ['penaltyMinutes', 'Minutes de pénalité']];
  const TSF = [['totalYards', 'Yards gagnés'], ['netPassingYards', 'À la passe'], ['rushingYards', 'À la course'], ['firstDowns', 'Premiers essais'], ['thirdDownEff', 'Conversions de 3e tentative'], ['turnovers', 'Pertes de balle'], ['sacksYardsLost', 'Sacks subis'], ['totalPenaltiesYards', 'Pénalités'], ['possessionTime', 'Possession']];
  const POS = { G: 'G', GK: 'G', D: 'D', 'CD-L': 'D', 'CD-R': 'D', CD: 'D', LB: 'D', RB: 'D', 'LWB': 'D', 'RWB': 'D', M: 'M', CM: 'M', DM: 'M', AM: 'M', 'CM-L': 'M', 'CM-R': 'M', LM: 'M', RM: 'M', F: 'A', CF: 'A', LW: 'A', RW: 'A', 'CF-L': 'A', 'CF-R': 'A', ST: 'A' };
  function sumNorm(j, g) {
    const box = j.boxscore || {}, H = g.home.id, side = (id) => String(id) === H ? 'h' : 'a', names = {};
    const stats = (box.teams || []).map(t => { const S = {}; (t.statistics || []).forEach(x => { S[x.name] = x.displayValue; }); return { side: side((t.team || {}).id), S }; });
    const L = g.sp === 'b' ? TSB : g.sp === 'h' ? TSH : g.sp === 'f' ? TSF : g.sp === 's' ? TSS : [], ts = { h: (stats.find(x => x.side === 'h') || {}).S || {}, a: (stats.find(x => x.side === 'a') || {}).S || {} };
    const fmt = (v, u) => { if (v == null || v === '') return ''; if (u === '%') { const n = num(v); return n == null ? String(v) : (n <= 1 && /\./.test(String(v)) ? Math.round(n * 100) : Math.round(n)) + ' %'; } return String(v); };
    const team = L.map(([k, n, u]) => ({ n, h: fmt(ts.h[k], u), a: fmt(ts.a[k], u) })).filter(x => x.h !== '' || x.a !== '');
    let players = null, lineups = null;
    if (g.sp === 'b') {
      players = { h: [], a: [] };
      (box.players || []).forEach(t => { const sd = side((t.team || {}).id), st = (t.statistics || [])[0] || {}, K = st.keys || [];
        (st.athletes || []).forEach(a => { const at = a.athlete || {}; names[at.id] = at.shortName || at.displayName; if (a.didNotPlay || !(a.stats || []).length) return; const v = (k) => a.stats[K.indexOf(k)];
          players[sd].push({ id: String(at.id || ''), n: at.shortName || at.displayName, full: at.displayName, st: !!a.starter, min: v('minutes'), pts: v('points'), reb: v('rebounds'), ast: v('assists'), fg: v('fieldGoalsMade-fieldGoalsAttempted'), tp: v('threePointFieldGoalsMade-threePointFieldGoalsAttempted'), pm: v('plusMinus') }); }); });
    } else if (g.sp === 's') {
      lineups = { h: null, a: null };
      (j.rosters || []).forEach(r => { const sd = side((r.team || {}).id), P = (r.roster || []).map(a => { const at = a.athlete || {}, S = {}; (a.stats || []).forEach(x => { S[x.name] = x.value; }); names[at.id] = at.displayName;
        return { id: String(at.id || ''), n: at.displayName, num: a.jersey || '', pos: POS[((a.position || {}).abbreviation || '').toUpperCase()] || '', st: !!a.starter, inn: !!a.subbedIn, out: !!a.subbedOut, place: +(a.formationPlace || 99), g: S.totalGoals || 0, as: S.goalAssists || 0, y: S.yellowCards || 0, r: S.redCards || 0 }; });
        lineups[sd] = { f: r.formation || '', xi: P.filter(p => p.st).sort((x, y) => x.place - y.place), bench: P.filter(p => !p.st && p.inn) }; });
    }
    // Direct : NBA = paniers et fins de quart-temps ; football = temps forts (keyEvents).
    let plays = [];
    if (g.sp === 'h') {
      plays = (j.plays || []).filter(p => p.scoringPlay || /End (Period|Game)|Period End|Game End/i.test(((p.type || {}).text || ''))).map(p => {
        const per = ((p.period || {}).number) | 0, P = per >= 5 ? 'T.a.b.' : per === 4 ? 'Prol.' : 'P' + per, pp = (p.participants || []).map(x => (x.athlete || {}).displayName).filter(Boolean);
        if (!p.scoringPlay) return { k: 'end', t: /Game/i.test(p.type.text) ? 'Fin du match' : 'Fin de la ' + (per >= 4 ? 'prolongation' : per + (per === 1 ? 're' : 'e') + ' période'), when: P, side: '', sc: p.awayScore + '–' + p.homeScore };
        const pp2 = /power play/i.test(p.text || '') ? ' (supériorité numérique)' : /short.?handed/i.test(p.text || '') ? ' (en infériorité)' : /empty net/i.test(p.text || '') ? ' (cage vide)' : '';
        return { k: 'pt', v: 3, t: 'But de ' + (pp[0] || '?') + pp2 + (pp[1] ? ' (passe de ' + pp.slice(1, 3).join(' et ') + ')' : ''), when: P + ' · ' + ((p.clock || {}).displayValue || ''), side: side((p.team || {}).id), sc: p.awayScore + '–' + p.homeScore };
      }).filter((x, i, L) => !(x.k === 'end' && L[i + 1] && L[i + 1].t === 'Fin du match')).reverse();
    } else if (g.sp === 'f') {
      const FT = [[/passing touchdown/i, 'Touchdown à la passe'], [/rushing touchdown/i, 'Touchdown à la course'], [/(interception|fumble).*touchdown|return touchdown/i, 'Touchdown en défense'], [/touchdown/i, 'Touchdown'], [/field goal/i, 'Field goal'], [/safety/i, 'Safety'], [/two.?point/i, 'Transformation à 2 points']];
      plays = (j.scoringPlays || []).map(p => { const ty = String((p.type || {}).text || ''), per = ((p.period || {}).number) | 0, lab = (FT.find(([r]) => r.test(ty)) || [0, ty])[1];
        return { k: 'pt', v: /touchdown/i.test(ty) ? 3 : 2, t: lab + ' · ' + String(p.text || '').replace(/\s*\(([^)]*)\)\s*$/, '').replace(/ Yd /g, ' yards ').replace(/ pass from /, ', passe de ').replace(/ run$/, ', course').replace(/\s*Field Goal\s*$/i, '').trim(), when: (per > 4 ? 'Prol.' : 'QT' + per) + ' · ' + ((p.clock || {}).displayValue || ''), side: side((p.team || {}).id), sc: p.awayScore + '–' + p.homeScore }; }).reverse();
    } else if (g.sp === 'b') {
      plays = (j.plays || []).filter(p => p.scoringPlay || /End (Period|Game)/.test((p.type || {}).text || '')).map(p => {
        const per = ((p.period || {}).number) | 0, P = per > 4 ? 'Prol.' + (per > 5 ? ' ' + (per - 4) : '') : 'QT' + per, pp = p.participants || [], who = pp[0] ? names[(pp[0].athlete || {}).id] || '' : '', ast = pp[1] && /assist/i.test(p.text || '') ? names[(pp[1].athlete || {}).id] || '' : '';
        if (!p.scoringPlay) return { k: 'end', t: /End Game/.test(p.type.text) ? 'Fin du match' : 'Fin du ' + (per > 4 ? 'temps' : per + (per === 1 ? 'er' : 'e') + ' quart-temps'), when: P, side: '', sc: p.awayScore + '–' + p.homeScore };
        const v = p.scoreValue | 0, ty = String((p.type || {}).text || ''), what = v === 1 ? 'lancer franc' : v === 3 ? 'à 3 points' : /Dunk/i.test(ty) ? 'dunk' : /Layup/i.test(ty) ? 'double pas' : 'à 2 points';
        return { k: 'pt', v, t: (who || 'Panier') + ' · ' + what + (ast ? ' (passe de ' + ast + ')' : ''), when: P + ' · ' + ((p.clock || {}).displayValue || ''), side: side((p.team || {}).id), sc: p.awayScore + '–' + p.homeScore };
      }).filter((x, i, L) => !(x.k === 'end' && L[i + 1] && L[i + 1].t === 'Fin du match')).reverse();
    } else {
      let hs = 0, as = 0;
      plays = (j.keyEvents || []).map(e => {
        const ty = String((e.type || {}).type || ''), tx = String(e.text || ''), P = (e.participants || []).map(x => (x.athlete || {}).displayName).filter(Boolean), sd = e.team ? side(e.team.id) : '', min = String((e.clock || {}).displayValue || '').replace(/'/g, '’');
        const m = /^Goal!.*?\s(\d+),.*?\s(\d+)\./.exec(tx); let k = '', t = '';
        if (/own-goal/.test(ty)) { k = 'but'; t = 'But contre son camp' + (P[0] ? ' de ' + P[0] : ''); }
        else if (/penalty---scored/.test(ty)) { k = 'but'; t = 'But de ' + (P[0] || '?') + ' sur penalty'; }
        else if (/goal/.test(ty)) { k = 'but'; t = 'But de ' + (P[0] || '?') + (P[1] ? ' (passe de ' + P[1] + ')' : ''); }
        else if (/penalty/.test(ty)) { k = 'info'; t = 'Penalty manqué' + (P[0] ? ' par ' + P[0] : ''); }
        else if (/yellow/.test(ty)) { k = 'jaune'; t = 'Carton jaune pour ' + (P[0] || '?'); }
        else if (/red/.test(ty)) { k = 'rouge'; t = 'Carton rouge pour ' + (P[0] || '?'); }
        else if (/substitution/.test(ty)) { k = 'sub'; t = (P[0] || '?') + ' remplace ' + (P[1] || '?'); }
        else if (/kickoff/.test(ty)) { k = 'info'; t = 'Coup d’envoi'; }
        else if (/halftime/.test(ty)) { k = 'info'; t = 'Mi-temps'; }
        else if (/start-2nd-half/.test(ty)) { k = 'info'; t = 'Reprise'; }
        else if (/end-regular-time/.test(ty)) { k = 'info'; t = 'Fin du temps réglementaire'; }
        else if (/start-extra|extra-time/.test(ty)) { k = 'info'; t = 'Prolongation'; }
        else if (/shootout/.test(ty)) { k = 'info'; t = 'Tirs au but'; }
        else if (/end|full-time|final/.test(ty) && !/delay/.test(ty)) { k = 'info'; t = 'Fin du match'; }
        else return null;
        if (g.sp !== 's') return null;
        if (k === 'but') { if (m) { hs = +m[1]; as = +m[2]; } else if (sd === 'h') hs++; else if (sd === 'a') as++; }
        return { k, t, when: min, side: sd, sc: k === 'but' ? hs + '–' + as : '' };
      }).filter(Boolean).reverse();
    }
    return { team, players, lineups, plays, at: Date.now() };
  }
  async function summary(g) {
    if (g.sp === 'r') return { team: [], players: null, lineups: null, plays: [], at: Date.now(), none: true };
    const m = SM[g.key], ttl = g.st === 'in' ? 20e3 : 10 * 6e4;
    if (m && (m.p || Date.now() - m.at < ttl)) return m.p || m.v;
    const p = get(B + LG[g.lg].p + '/summary?event=' + g.id).then(j => { const v = sumNorm(j, g); SM[g.key] = { at: Date.now(), v }; return v; })
      .catch(e => { if (m && m.v) { SM[g.key] = { at: Date.now(), v: m.v }; return m.v; } delete SM[g.key]; throw e; });
    SM[g.key] = { ...(m || {}), p }; return p;
  }
  // Effectif d'une équipe (veille d'équipe) : noms complets des joueurs.
  async function roster(t) { const lg = t.sp === 'b' ? 'nba' : (LG[t.lg] && !EU.includes(t.lg) ? t.lg : 'fra.1'); const j = await get(B + LG[lg].p + '/teams/' + t.id + '/roster');
    const L = (j.athletes || []).flatMap(a => a && a.items ? a.items : [a]); return L.map(a => a && (a.displayName || a.fullName)).filter(Boolean); }


  // v54 : un mois d'une compétition (?dates=AAAAMM ; les plages AAAAMMJJ-AAAAMMJJ sont refusées). Cache 15 min (2 min s'il y a un match en cours).
  const mMem = {};
  async function month(lg, ym) {
    const L = LG[lg]; if (!L) return []; const k = lg + '|' + ym, m = mMem[k];
    if (m && (m.p || Date.now() - m.at < (m.live ? 2 * 6e4 : 15 * 6e4))) return m.p || m.list;
    const p = get(B + L.p + '/scoreboard?dates=' + ym + '&limit=400').then(j => { const list = (j.events || []).map(e => { try { return norm(e, lg); } catch (er) { return null; } }).filter(Boolean); mMem[k] = { at: Date.now(), list, live: list.some(g => g.st === 'in') }; return list; })
      .catch(e => { if (m && m.list) { mMem[k] = { ...m, at: Date.now() }; return m.list; } delete mMem[k]; throw e; });
    mMem[k] = { ...(m || {}), p }; return p;
  }
  const ymOf = (t) => { const d = new Date(t); return d.getFullYear() + pad(d.getMonth() + 1); };
  async function monthsAround(lgs, from, to) {
    const now = Date.now(); from = from || now - 45 * 864e5; to = to || now + 45 * 864e5; const yms = [];
    for (let t = from; t <= to + 31 * 864e5; t += 15 * 864e5) { const y = ymOf(Math.min(t, to)); if (!yms.includes(y)) yms.push(y); }
    const R = await Promise.all(lgs.filter(k => LG[k]).flatMap(lg => yms.map(y => month(lg, y).catch(() => null))));
    if (R.length && R.every(r => r === null)) throw new Error(api.lastErr || 'calendrier indisponible');
    const seen = {}, out = []; R.forEach(r => (r || []).forEach(g => { if (seen[g.key] || g.t < from - 864e5 || g.t > to + 864e5) return; seen[g.key] = 1; out.push(g); })); return out.sort((a, b) => a.t - b.t);
  }

  // Agenda (v54) : matchs à venir des équipes suivies (calendrier de l'équipe) et des ligues favorites (mois de la compétition), et séances de F1.
  async function agenda(list, o) {
    o = o || {}; const now = Date.now(), from = now - 3 * 36e5, to = now + (o.days || 14) * 864e5, out = [], seen = {}; let err = 0, ok = 0;
    const push = (g, why) => { if (seen[g.key] || g.t < from || g.t > to || g.st === 'post') return; seen[g.key] = 1; out.push({ ...g, why }); };
    const favs = (o.leagues || []).filter(k => LG[k] && !LG[k].solo);
    await Promise.all([
      ...(list || []).filter(t => LG[t.lg] && t.sp !== 'r').map(t => schedule(t).then(L => { ok++; L.forEach(g => push(g, 'tm')); }).catch(() => { err++; })),
      ...(list || []).filter(t => t.sp === 'r').map(t => monthsAround([t.lg].concat(extra(t)), from, to).then(L => { ok++; L.filter(g => g.home.id === t.id || g.away.id === t.id).forEach(g => push(g, 'tm')); }).catch(() => { err++; })),
      monthsAround(favs, from, to).then(L => { ok++; L.forEach(g => push(g, 'lg')); }).catch(() => { err++; }),
      (o.leagues || []).includes('f1') ? f1().then(F => { ok++; [F.cur, F.next].filter(Boolean).forEach(ev => (ev.sessions || []).forEach(s => { if (s.t >= from && s.t <= to && s.st !== 'post') out.push({ key: 'f1:' + ev.id + ':' + s.k, lg: 'f1', lgN: 'Formule 1', sp: 'm', t: s.t, st: s.st, txt: s.st === 'in' ? 'En cours' : hm(s.t), solo: s.n + ' · ' + ev.n, why: 'lg', dur: s.k === 'Race' ? 2 : 1 }); })); }).catch(() => { err++; }) : Promise.resolve()
    ]);
    out.sort((a, b) => a.t - b.t); return { list: out, err: err > 0 && !ok };
  }

  // Formule 1 (v54) : Grand Prix en cours ou dernier (séances, trois premiers), prochain Grand Prix (calendrier). Cache 2 min (20 s en séance).
  const GPN = [['Abu Dhabi', 'd’Abou Dabi'], ['Saudi Arabian', 'd’Arabie saoudite'], ['Australian', 'd’Australie'], ['Austrian', 'd’Autriche'], ['Azerbaijan', 'd’Azerbaïdjan'], ['Bahrain', 'de Bahreïn'], ['Belgian', 'de Belgique'], ['British', 'de Grande-Bretagne'],
    ['Canadian', 'du Canada'], ['Chinese', 'de Chine'], ['Dutch', 'des Pays-Bas'], ['Emilia', 'd’Émilie-Romagne'], ['Spanish', 'd’Espagne'], ['Barcelona', 'de Barcelone'], ['Madrid', 'de Madrid'], ['Hungarian', 'de Hongrie'], ['Italian', 'd’Italie'], ['Japanese', 'du Japon'],
    ['Las Vegas', 'de Las Vegas'], ['Mexico', 'de Mexico'], ['Miami', 'de Miami'], ['Monaco', 'de Monaco'], ['Qatar', 'du Qatar'], ['São Paulo', 'de São Paulo'], ['Sao Paulo', 'de São Paulo'], ['Singapore', 'de Singapour'], ['United States', 'des États-Unis'], ['French', 'de France']];
  const gpName = (s) => { s = String(s || ''); const x = GPN.find(([e]) => s.includes(e)); return x ? 'Grand Prix ' + x[1] : s.replace(/^.*?(\b[A-Z][\w-]+(?: [A-Z][\w-]+)? Grand Prix)$/, '$1'); };
  const SESS = { FP1: 'Essais libres 1', FP2: 'Essais libres 2', FP3: 'Essais libres 3', Qual: 'Qualifications', SS: 'Qualifs sprint', SQ: 'Qualifs sprint', Sprint: 'Sprint', Race: 'Course' };
  let fMem = null;
  function f1Ev(e) {
    const ss = (e.competitions || []).map(c => { const ab = ((c.type || {}).abbreviation) || '', st = ((c.status || {}).type || {}).state || 'pre';
      const top = (c.competitors || []).slice().sort((a, b) => (a.order || 99) - (b.order || 99)).slice(0, 3).map(x => ({ pos: x.order, n: (x.athlete || {}).displayName || '', sh: (x.athlete || {}).shortName || '', flag: ((x.athlete || {}).flag || {}).href || '' }));
      return { k: ab, n: SESS[ab] || ab, t: +new Date(c.date), st, txt: st === 'in' ? (((c.status || {}).type || {}).shortDetail || 'En cours') : st === 'post' ? 'Terminé' : hm(c.date), top: st === 'pre' ? [] : top }; }).sort((a, b) => a.t - b.t);
    const c0 = (e.competitions || [])[0] || {};
    return { id: String(e.id), n: gpName(e.name || e.shortName), t: +new Date(e.date), end: ss.length ? ss[ss.length - 1].t : +new Date(e.date), where: ((c0.venue || {}).fullName) || '', city: (((c0.venue || {}).address || {}).city) || '', sessions: ss, st: ss.some(s => s.st === 'in') ? 'in' : ss.length && ss.every(s => s.st === 'post') ? 'post' : 'pre' };
  }
  async function f1() {
    const m = fMem; if (m && (m.p || Date.now() - m.at < (m.v && m.v.cur && m.v.cur.st === 'in' ? 20e3 : 2 * 6e4))) return m.p || m.v;
    const p = get(B + 'racing/f1/scoreboard').then(async j => {
      const L = (j.leagues || [])[0] || {}, cur = (j.events || [])[0] ? f1Ev(j.events[0]) : null, now = Date.now();
      const cal = (L.calendar || []).map(c => ({ n: gpName(c.label), t: +new Date(c.startDate), end: +new Date(c.endDate) })).filter(c => c.t);
      let next = null; const nx = cal.find(c => c.end > now && (!cur || c.t > cur.end + 864e5));
      if (nx && (!cur || cur.st === 'post')) { try { const j2 = await get(B + 'racing/f1/scoreboard?dates=' + ymd(new Date(nx.t + 864e5))); next = (j2.events || [])[0] ? f1Ev(j2.events[0]) : { id: 'x', n: nx.n, t: nx.t, end: nx.end, sessions: [], st: 'pre' }; } catch (e) { next = { id: 'x', n: nx.n, t: nx.t, end: nx.end, sessions: [], st: 'pre' }; } }
      const v = { cur, next, rest: cal.filter(c => c.t > now).length, at: Date.now() }; fMem = { at: Date.now(), v }; return v;
    }).catch(e => { if (m && m.v) { fMem = { at: Date.now(), v: m.v }; return m.v; } fMem = null; throw e; });
    fMem = { ...(m || {}), p }; return p;
  }

  // Tennis (v54) : tournoi(s) en cours sur le circuit (ATP ou WTA), simples seulement. Matchs en cours, terminés depuis 30 h, à venir dans 20 h ;
  // Français d'abord, puis les tours les plus avancés. Hors saison : date de reprise. Cache 1 min (20 s si un match est en cours).
  const RND = [[/final$/i, 'Finale', 7], [/semi/i, 'Demi-finale', 6], [/quarter/i, 'Quart de finale', 5], [/round of 16|4th round|fourth/i, '8e de finale', 4], [/round of 32|3rd round|third/i, '3e tour', 3], [/round of 64|2nd round|second/i, '2e tour', 2], [/round of 128|1st round|first/i, '1er tour', 1], [/qualif/i, 'Qualifications', 0], [/round robin|group/i, 'Poules', 3]];
  const TOURN = [[/Australian Open/i, 'Open d’Australie'], [/Roland Garros|French Open/i, 'Roland-Garros'], [/Wimbledon/i, 'Wimbledon'], [/US Open/i, 'US Open'], [/ATP Finals/i, 'Masters'], [/WTA Finals/i, 'Masters'], [/Davis Cup/i, 'Coupe Davis'], [/Billie Jean King/i, 'Billie Jean King Cup']];
  const tMem2 = {};
  async function tennis(tour) {
    const m = tMem2[tour]; if (m && (m.p || Date.now() - m.at < (m.live ? 20e3 : 6e4))) return m.p || m.v;
    const p = get(B + 'tennis/' + tour + '/scoreboard').then(async j => {
      const now = Date.now(), want = tour === 'wta' ? /women.?s singles/i : /^men.?s singles/i, evs = [];
      (j.events || []).forEach(e => {
        const nm = (TOURN.find(([r]) => r.test(e.name || '')) || [0, e.name])[1], matches = [];
        (e.groupings || []).filter(g => want.test(((g.grouping || {}).displayName) || '')).forEach(g => (g.competitions || []).forEach(c => {
          const st = ((c.status || {}).type || {}).state || 'pre', t = +new Date(c.date), rn = ((c.round || {}).displayName) || '', R = RND.find(([r]) => r.test(rn)) || [0, rn, 1];
          if (!(st === 'in' || (st === 'post' && t > now - 30 * 36e5) || (st === 'pre' && t < now + 20 * 36e5 && t > now - 6 * 36e5))) return;
          const P = (c.competitors || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map(x => { const a = x.athlete || {}, fl = (a.flag || {}).alt || '';
            return { id: String(x.id || ''), n: a.displayName || '', sh: a.shortName || a.displayName || '', flag: (a.flag || {}).href || '', fra: /^(France|FRA)$/i.test(fl), seed: ((x.curatedRank || {}).current) || '', win: !!x.winner, sets: (x.linescores || []).map(l => ({ v: l.value != null ? Math.round(l.value) : '', tb: l.tiebreak != null ? l.tiebreak : null, w: !!l.winner })) }; });
          if (P.length !== 2 || P.some(x => !x.n || /^TBD$/i.test(x.n))) return;
          matches.push({ key: tour + ':' + c.id, id: String(c.id), t, st, rnd: R[1], rk: R[2], txt: st === 'in' ? 'En cours' : st === 'post' ? (/retired|walkover/i.test(JSON.stringify(c.notes || '')) ? 'Abandon' : 'Terminé') : hm(t), court: ((c.venue || {}).court) || '', P, fra: P.some(x => x.fra) });
        }));
        matches.sort((a, b) => (a.st === 'in' ? 0 : 1) - (b.st === 'in' ? 0 : 1) || (b.fra - a.fra) || b.rk - a.rk || (a.st === 'pre' ? a.t - b.t : b.t - a.t));
        evs.push({ id: String(e.id), n: nm, major: !!e.major, t: +new Date(e.date), end: +new Date(e.endDate || e.date), where: ((e.venue || {}).fullName) || '', matches: matches.slice(0, 12), live: matches.some(x => x.st === 'in') });
      });
      let resume = 0; if (!evs.length) { const cal = ((((j.leagues || [])[0] || {}).calendar) || []).map(x => +new Date(typeof x === 'string' ? x : x.startDate)).filter(t => t > now).sort((a, b) => a - b); resume = cal[0] || 0; }
      const v = { tour, evs, resume, at: Date.now() }; tMem2[tour] = { at: Date.now(), v, live: evs.some(e => e.live) }; return v;
    }).catch(e => { if (m && m.v) { tMem2[tour] = { ...m, at: Date.now() }; return m.v; } delete tMem2[tour]; throw e; });
    tMem2[tour] = { ...(m || {}), p }; return p;
  }

  // Fiche d'un joueur (v54) : /apis/common/v3/…/athletes/{id} et /overview (statistiques de la saison, derniers matchs). Cache 30 min.
  const B3 = 'https://site.api.espn.com/apis/common/v3/sports/', aMem = {};
  const POSF = { b: { G: 'Arrière', PG: 'Meneur', SG: 'Arrière', F: 'Ailier', SF: 'Ailier', PF: 'Ailier fort', C: 'Pivot', 'G-F': 'Arrière-ailier', 'F-C': 'Ailier-pivot' }, s: { G: 'Gardien', GK: 'Gardien', D: 'Défenseur', M: 'Milieu', F: 'Attaquant' }, h: { C: 'Centre', LW: 'Ailier gauche', RW: 'Ailier droit', D: 'Défenseur', G: 'Gardien' } };
  const STL = { GP: 'Matchs', MIN: 'Min', PTS: 'Pts', REB: 'Reb', AST: 'PD', 'FG%': 'Tirs %', '3P%': '3 pts %', 'FT%': 'LF %', STRT: 'Tit.', APP: 'Matchs', G: 'Buts', A: 'Passes D.', SHOT: 'Tirs', SOG: 'Cadrés', YC: 'CJ', RC: 'CR' };
  const KEEP = { b: ['GP', 'MIN', 'PTS', 'REB', 'AST', 'FG%', '3P%'], s: ['STRT', 'G', 'A', 'SHOT', 'SOG', 'YC', 'RC'] };
  const cm = (h) => { const m = /(\d+)'\s*(\d+)/.exec(h || ''); return m ? Math.round((+m[1] * 12 + +m[2]) * 2.54) + ' cm' : h || ''; };
  const kg = (w) => { const m = /(\d+)\s*lbs/.exec(w || ''); return m ? Math.round(+m[1] * 0.4536) + ' kg' : w || ''; };
  async function athlete(lg, id) {
    const L = LG[lg]; if (!L) return null; const k = lg + ':' + id, m = aMem[k]; if (m && (m.p || Date.now() - m.at < 30 * 6e4)) return m.p || m.v;
    const base = B3 + L.p + '/athletes/' + id;
    const p = Promise.all([get(base), get(base + '/overview').catch(() => ({}))]).then(([j, o]) => {
      const a = j.athlete || {}, tm = a.team || {}, sp = L.sp, pos = a.position || {}, ab = pos.abbreviation || '';
      const St = o.statistics || {}, lab = St.labels || [], keep = KEEP[sp] || lab.slice(0, 7), idx = keep.map(x => lab.indexOf(x)).filter(i => i >= 0);
      const stats = { cols: idx.map(i => STL[lab[i]] || lab[i]), rows: (St.splits || []).filter(r => !/friendly/i.test(r.displayName || '')).slice(0, 3).map(r => ({ n: String(r.displayName || '').replace(/Regular Season/i, 'Saison régulière').replace(/Career/i, 'Carrière').replace(/^\d{4}-\d{2}\s*/, '').replace(/LALIGA|LaLiga/i, 'Liga').replace(/Champions League/i, 'Ligue des champions').replace(/Nations League/i, 'Ligue des nations'), v: idx.map(i => (r.stats || [])[i] || '–') })) };
      const GL = o.gameLog || {}, glS = ((GL.statistics || [])[0]) || {}, gl = glS.labels || [], gEv = GL.events || {}, gk = (KEEP[sp] ? KEEP[sp].filter(x => gl.includes(x)) : gl).filter(x => !/%/.test(x)).slice(0, 5);
      const log = (glS.events || []).slice(0, 5).map(x => { const e = gEv[x.eventId] || {}, op = e.opponent || {};
        return { id: x.eventId, d: e.gameDate ? +new Date(e.gameDate) : 0, at: e.atVs === '@' ? 'à' : 'contre', o: FR[op.displayName] || op.displayName || '', ologo: ((op.logos || [])[0] || {}).href || op.logo || '', res: e.gameResult === 'W' ? 'V' : e.gameResult === 'L' ? 'D' : e.gameResult === 'T' || e.gameResult === 'D' ? 'N' : '', sc: e.score || '', line: gk.map(c => ({ n: STL[c] || c, v: (x.stats || [])[gl.indexOf(c)] })).filter(c => c.v != null && c.v !== '') }; });
      const v = { id: String(id), lg, sp, n: a.displayName || a.fullName || '', first: a.firstName || '', last: a.lastName || '', photo: (a.headshot || {}).href || '', pos: ((POSF[sp] || {})[ab]) || pos.displayName || '', num: a.jersey || '',
        team: FR[tm.displayName] || tm.displayName || '', teamId: String(tm.id || ''), teamLogo: ((tm.logos || [])[0] || {}).href || '', age: a.age || '', dob: a.displayDOB || '', nat: a.citizenship || '', h: cm(a.displayHeight), w: kg(a.displayWeight), stats, log, at: Date.now() };
      aMem[k] = { at: Date.now(), v }; return v;
    }).catch(e => { if (m && m.v) { aMem[k] = { at: Date.now(), v: m.v }; return m.v; } delete aMem[k]; throw e; });
    aMem[k] = { ...(m || {}), p }; return p;
  }

  window.CarnetScores = Object.assign(api, { LEAGUES, LG, teams, day, games, find, arts, name, pats, ymd, standings, schedule, full, teamArts, summary, roster, EU, CUPS, US, SPN, month, agenda, f1, tennis, athlete });
})();
