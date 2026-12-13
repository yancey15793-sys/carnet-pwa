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
    const side = (x) => { const t = x.team || {}, o = { id: String(t.id), full: t.displayName, short: t.shortDisplayName, abbr: t.abbreviation, logo: t.logo || '', color: t.color || '', alt: t.alternateColor || '' };
      if (L.sp === 'r') o.abbr = RAB[name(o)] || fold(name(o)).slice(0, 3).toUpperCase();
      return { ...o, fr: name(o), sh: short(o), score: x.score != null && x.score !== '' && S.st !== 'pre' ? String(x.score) : '', win: !!x.winner, rec: ((x.records || [])[0] || {}).summary || '', rh: ((x.records || []).find(r => /home/i.test(r.type || r.name || '')) || {}).summary || '', ra: ((x.records || []).find(r => /road|away/i.test(r.type || r.name || '')) || {}).summary || '', lines: (x.linescores || []).map(l => l.value != null ? Math.round(l.value) : l.displayValue),
        lead: (Array.isArray(x.leaders) ? x.leaders : []).filter(l => LEAD[l.name] && l.leaders && l.leaders[0]).map(l => ({ cat: LEAD[l.name], who: (l.leaders[0].athlete || {}).displayName || '', v: l.leaders[0].displayValue || '' })), sh_: x.shootoutScore };
    };
    const cs = c.competitors || [], H = side(cs.find(x => x.homeAway === 'home') || cs[0] || {}), Aw = side(cs.find(x => x.homeAway === 'away') || cs[1] || {});
    const ev2 = (c.details || []).map(d => { const ty = (d.type || {}).text || '', goal = !!d.scoringPlay, red = /Red/.test(ty), yel = /Yellow/.test(ty);
      if (!goal && !red && !yel) return null; const who = (d.athletesInvolved || []).map(a => a.displayName || a.shortName).filter(Boolean)[0] || '';
      return { min: String((d.clock || {}).displayValue || '').replace(/'/g, '’'), side: String((d.team || {}).id) === H.id ? 'h' : 'a', kind: goal ? 'but' : red ? 'rouge' : 'jaune', who, x: goal ? (d.penaltyKick ? 'sp' : d.ownGoal ? 'csc' : '') : '' };
    }).filter(Boolean);
    return { key: lg + ':' + ev.id, lg, lgN: L.n, sp: L.sp, id: String(ev.id), t: +new Date(ev.date), st: S.st, txt: S.txt, day: S.day || '', home: H, away: Aw, venue: ((c.venue || {}).fullName) || '', city: (((c.venue || {}).address || {}).city) || '', ev: ev2, note: ((c.notes || [])[0] || {}).headline || '', stage: ((ev.season || {}).slug) || '', stype: +(((ev.season || {}).type)) || 0, syear: +(((ev.season || {}).year)) || 0,
      series: c.series ? { done: !!c.series.completed, w: Object.fromEntries((c.series.competitors || []).map(x => [String(x.id), x.wins | 0])), win: String(((c.series.competitors || []).find(x => x.winner) || {}).id || '') } : null, leg: ((c.leg || {}).value) | 0 };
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
    // v55 : avant-match (probabilités, forme, face-à-face, absents, joueurs à suivre) et vidéos.
    const tmO = (t) => { t = t || {}; const o = { full: t.displayName, short: t.shortDisplayName }; return { id: String(t.id || ''), n: short(o) || t.abbreviation || '', logo: t.logo || ((t.logos || [])[0] || {}).href || '' }; };
    const RES = { W: 'V', L: 'D', D: 'N', T: 'N' };
    const form = { h: [], a: [] }; (j.lastFiveGames || []).forEach(x => { form[side((x.team || {}).id)] = (x.events || []).map(e => { const o = tmO(e.opponent); return { id: String(e.id || ''), r: RES[e.gameResult] || '', at: e.atVs === '@' ? 'à' : 'contre', o: o.n, ologo: o.logo, sc: e.homeTeamScore != null && e.awayTeamScore != null ? (e.atVs === '@' ? e.awayTeamScore + '–' + e.homeTeamScore : e.homeTeamScore + '–' + e.awayTeamScore) : String(e.score || '').replace('-', '–'), t: e.gameDate ? +new Date(e.gameDate) : 0 }; }).sort((a, b) => b.t - a.t).slice(0, 5); });
    const ser = (j.seasonseries || []).find(x => /head-to-head/i.test(x.type || '')) || (j.seasonseries || [])[0];
    const h2h = ser ? (ser.events || []).filter(e => (e.status || ((e.statusType || {}).state)) === 'post' || ((e.statusType || {}).completed)).map(e => { const C = e.competitors || [], h = C.find(x => x.homeAway === 'home') || C[0] || {}, a = C.find(x => x.homeAway === 'away') || C[1] || {}, th = tmO(h.team), ta = tmO(a.team);
      return { id: String(e.id || ''), t: +new Date(e.date), h: th.n, hid: th.id, hlogo: th.logo, a: ta.n, aid: ta.id, alogo: ta.logo, hs: h.score != null ? String(h.score) : '', as: a.score != null ? String(a.score) : '', hw: !!h.winner, aw: !!a.winner }; }).sort((x, y) => y.t - x.t).slice(0, 5) : [];
    let prob = null; const pr = j.predictor;
    if (pr && pr.homeTeam && pr.awayTeam) { const ph = num(pr.homeTeam.gameProjection), pa = num(pr.awayTeam.gameProjection); if (ph != null && pa != null) prob = { h: Math.round(ph), a: Math.round(pa), d: null, src: 'ESPN' }; }
    if (!prob && g.sp === 's') { const o = (j.odds || []).find(x => x && x.homeTeamOdds && x.awayTeamOdds && x.drawOdds), ip = (ml) => { ml = num(ml); return ml == null ? null : ml > 0 ? 100 / (ml + 100) : -ml / (-ml + 100); };
      if (o) { const h = ip(o.homeTeamOdds.moneyLine), a = ip(o.awayTeamOdds.moneyLine), d = ip(o.drawOdds.moneyLine); if (h && a && d) { const T = h + a + d; prob = { h: Math.round(h / T * 100), a: Math.round(a / T * 100), d: Math.round(d / T * 100), src: 'cotes' }; prob.d = 100 - prob.h - prob.a; } } }
    const INJ = { out: 'Absent', 'day-to-day': 'Incertain', questionable: 'Incertain', doubtful: 'Douteux', probable: 'Probable', suspension: 'Suspendu', 'injured reserve': 'Blessé (longue durée)', 'injured-reserve': 'Blessé (longue durée)' };
    const BODY = { Ankle: 'cheville', Knee: 'genou', Hamstring: 'ischio-jambiers', Groin: 'aine', Back: 'dos', Shoulder: 'épaule', Foot: 'pied', Hip: 'hanche', Calf: 'mollet', Wrist: 'poignet', Hand: 'main', Finger: 'doigt', Concussion: 'commotion', Illness: 'maladie', Rest: 'repos', Thigh: 'cuisse', Quadriceps: 'quadriceps', Achilles: 'tendon d’Achille', Elbow: 'coude', 'Lower Body': 'bas du corps', 'Upper Body': 'haut du corps', Personal: 'raisons personnelles', Toe: 'orteil', Neck: 'cou', Head: 'tête', Ribs: 'côtes', Abdomen: 'abdomen', Chest: 'poitrine', Leg: 'jambe', Shin: 'tibia', Face: 'visage', Eye: 'œil', Nose: 'nez', Jaw: 'mâchoire' };
    const inj = { h: [], a: [] }; (j.injuries || []).forEach(t => { const sd = side((t.team || {}).id); inj[sd] = (t.injuries || []).map(i => { const at = i.athlete || {}, d = i.details || {}, stx = String(i.status || ((i.type || {}).description) || '').toLowerCase();
      return { id: String(at.id || ''), n: at.displayName || '', st: INJ[stx] || i.status || '', why: BODY[d.type] || (d.type ? String(d.type).toLowerCase() : ''), back: d.returnDate ? new Date(d.returnDate + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '', out: /^out|injured|suspension/.test(stx) }; }).filter(x => x.n).slice(0, 8); });
    const LDN = { pointsPerGame: 'Points', reboundsPerGame: 'Rebonds', assistsPerGame: 'Passes déc.', goals: 'Buts', assists: 'Passes déc.', points: 'Points', goalsLeaders: 'Buts', assistsLeaders: 'Passes déc.', passingYards: 'Yards à la passe', rushingYards: 'Yards à la course', receivingYards: 'Yards en réception', sacks: 'Sacks', totalTackles: 'Plaquages' };
    const lead = { h: [], a: [] }; if (g.st === 'pre') (j.leaders || []).forEach(t => { const sd = side((t.team || {}).id); lead[sd] = (t.leaders || []).filter(c => LDN[c.name] && c.leaders && c.leaders[0] && c.leaders[0].athlete).slice(0, 3).map(c => { const x = c.leaders[0], at = x.athlete;
      return { cat: LDN[c.name], id: String(at.id || ''), n: at.displayName || '', photo: (at.headshot || {}).href || '', v: String(x.displayValue || '').replace(/Matches: (\d+), Goals: (\d+)/, '$2 buts en $1 matchs').replace(/Matches: (\d+), Assists: (\d+)/, '$2 passes en $1 matchs') }; }); });
    const pre = { prob, form, h2h, inj, lead, any: !!(prob || form.h.length || form.a.length || h2h.length || inj.h.length || inj.a.length || lead.h.length || lead.a.length) };
    const vids = (j.videos || []).map(v => { const L = v.links || {}, src = ((L.source || {}).HD || {}).href || (L.source || {}).href || (((L.mobile || {}).source) || {}).href || ''; return { id: String(v.id || ''), t: v.headline || v.title || '', d: v.duration | 0, img: v.thumbnail || '', src }; }).filter(v => /\.mp4(\?|$)/i.test(v.src)).slice(0, 12);
    // v56 : analyse du match (probabilité de victoire, carte des tirs, tirs par quart d'heure).
    const an = sumAn(j, g, side);
    return { team, players, lineups, plays, pre, vids, an, at: Date.now() };
  }
  function sumAn(j, g, side) {
    const an = { wp: null, shots: [], per: null };
    const W = j.winprobability || [], P = j.plays || [];
    if (W.length > 4) {
      const pi = {}; P.forEach((p, i) => { pi[String(p.id)] = p; });
      const n = W.length, step = Math.max(1, Math.ceil(n / 160)), pts = [], marks = []; let lastPer = 0;
      W.forEach((w, i) => { const p = pi[String(w.playId)], per = p && p.period ? p.period.number | 0 : 0, x = n > 1 ? i / (n - 1) : 0;
        if (per && lastPer && per > lastPer) marks.push({ x, l: g.sp === 'b' ? (per > 4 ? 'Prol.' : 'QT' + per) : g.sp === 'h' ? (per > 3 ? 'Prol.' : 'P' + per) : (per > 4 ? 'Prol.' : 'QT' + per) });
        if (per > lastPer) lastPer = per;
        if (i % step === 0 || i === n - 1) { const h = num(w.homeWinPercentage); if (h != null) pts.push([+x.toFixed(4), Math.round(h * 1000) / 10]); } });
      if (pts.length > 2) an.wp = { pts, marks, end: pts[pts.length - 1][1] };
    }
    if (g.sp === 's') {
      const C = (((j.header || {}).competitions || [])[0] || {}).competitors || [], byN = {}; C.forEach(c => { const t = c.team || {}; byN[t.displayName] = side(t.id); byN[t.name] = side(t.id); });
      const per = { h: [0, 0, 0, 0, 0, 0], a: [0, 0, 0, 0, 0, 0] };
      (j.commentary || []).forEach(x => { const p = x.play || {}, ty = String((p.type || {}).text || ''); if (!/shot|goal|penalty - scored/i.test(ty) || /own goal/i.test(ty) || p.fieldPositionX == null) return;
        const sd = byN[(p.team || {}).displayName] || (p.team && p.team.id ? side(p.team.id) : ''); if (!sd) return;
        const k = /goal|scored/i.test(ty) ? 'g' : /on target/i.test(ty) ? 'on' : /woodwork/i.test(ty) ? 'post' : /blocked/i.test(ty) ? 'bl' : 'off';
        const mn = String((p.clock || {}).displayValue || ''), m = parseInt(mn, 10) || 0, b = Math.min(5, Math.max(0, Math.floor((m - 1) / 15)));
        per[sd][b]++;
        an.shots.push({ s: sd, x: +p.fieldPositionX, y: +p.fieldPositionY, k, min: mn.replace(/'/g, '’'), who: (((p.participants || [])[0] || {}).athlete || {}).displayName || '', pen: /penalty/i.test(ty) }); });
      if (an.shots.length) an.per = per;
    } else if (g.sp === 'b') {
      P.forEach(p => { const c = p.coordinate; if (!p.shootingPlay || !c || (p.pointsAttempted | 0) < 2 || c.x < -2 || c.x > 52 || c.y < -3 || c.y > 50) return;
        an.shots.push({ s: side((p.team || {}).id), x: c.x, y: c.y, k: p.scoringPlay ? 'g' : 'off', v: p.pointsAttempted | 0 }); });
    }
    an.any = !!(an.wp || an.shots.length);
    return an;
  }
  // v56 : meilleurs joueurs d'une compétition (football : buteurs et passeurs ; NBA, NHL, NFL : catégories de la saison). Cache 6 h (carnet-sport-leaders-v1).
  const LDK = 'carnet-sport-leaders-v1', LDM = {};
  const LDC = { b: [['pointsPerGame', 'Points', 'par match'], ['reboundsPerGame', 'Rebonds', 'par match'], ['assistsPerGame', 'Passes décisives', 'par match'], ['3PointsMadePerGame', 'Paniers à 3 points', 'par match'], ['stealsPerGame', 'Interceptions', 'par match'], ['blocksPerGame', 'Contres', 'par match']],
    h: [['points', 'Points', ''], ['goals', 'Buts', ''], ['assists', 'Passes décisives', ''], ['plusMinus', 'Différentiel +/-', ''], ['savePct', 'Gardiens · arrêts', '%'], ['wins', 'Gardiens · victoires', '']],
    f: [['passingYards', 'Yards à la passe', ''], ['rushingYards', 'Yards à la course', ''], ['receivingYards', 'Yards en réception', ''], ['passingTouchdowns', 'Touchdowns à la passe', ''], ['sacks', 'Sacks', ''], ['interceptions', 'Interceptions', '']] };
  const tmN = (t) => { t = t || {}; return short({ full: t.displayName || t.name || '', short: t.shortDisplayName || t.name || '' }) || t.abbreviation || ''; };
  async function leaders(lg) {
    const L = LG[lg]; if (!L || L.sp === 'r' || L.solo) return null;
    const all = LS.g(LDK, {}), c = all[lg]; if (c && Date.now() - c.at < 6 * 36e5) return c.v;
    if (LDM[lg]) return LDM[lg];
    const p = (async () => {
      let cats = [], sea = '';
      if (L.sp === 's') {
        const j = await get(B + L.p + '/statistics'); sea = ((/\d{4}-\d{2}/.exec(((j.season || {}).displayName) || '') || [])[0]) || '';
        cats = (j.stats || []).map(st => { const goals = /goal/i.test(st.name || '');
          return { k: st.name, n: goals ? 'Buteurs' : 'Passeurs', u: goals ? 'buts' : 'passes', rows: (st.leaders || []).slice(0, 15).map((x, i) => { const a = x.athlete || {}, t = a.team || {}, m = /Matches: (\d+)/.exec(x.displayValue || '');
            return { r: i + 1, id: String(a.id || ''), n: a.displayName || '', tid: String(t.id || ''), tn: tmN(t), tlogo: ((t.logos || [])[0] || {}).href || '', v: x.value != null ? String(Math.round(x.value)) : '', m: m ? +m[1] : null, photo: '' }; }).filter(r => r.n) }; }).filter(x => x.rows.length);
      } else {
        const j = await get(B.replace('/v2/', '/v3/') + L.p + '/leaders?limit=10'), C = ((j.leaders || {}).categories) || [];
        sea = ((/\d{4}(-\d{2})?/.exec(((j.requestedSeason || j.currentSeason || {}).displayName) || '') || [])[0]) || '';
        cats = (LDC[L.sp] || []).map(([k, n, u]) => { const x0 = C.find(x => x.name === k); if (!x0) return null;
          return { k, n, u, rows: (x0.leaders || []).slice(0, 10).map((x, i) => { const a = x.athlete || {}, t = x.team || {};
            return { r: i + 1, id: String(a.id || ''), n: a.displayName || '', tid: String(t.id || ''), tn: tmN(t), tlogo: ((t.logos || [])[0] || {}).href || '', v: String(x.displayValue || ''), m: null, photo: (a.headshot || {}).href || '', pos: (a.position || {}).abbreviation || '' }; }).filter(r => r.n) }; }).filter(x => x && x.rows.length);
      }
      const v = { cats, sea, at: Date.now() };
      if (cats.length) { const a2 = LS.g(LDK, {}); a2[lg] = { at: Date.now(), v }; LS.s(LDK, a2); }
      return v;
    })().finally(() => { delete LDM[lg]; });
    return (LDM[lg] = p);
  }
  // v56 : actus ESPN d'une équipe (/news?team=, 30 min en mémoire). Titres en anglais : traduits par CarnetTraduction côté page.
  const NWM = {};
  async function news(t) {
    const L = t && LG[t.lg]; if (!L || L.solo) return [];
    const k = t.lg + ':' + t.id, m = NWM[k]; if (m && (m.p || Date.now() - m.at < 30 * 6e4)) return m.p || m.v;
    const p = get(B + L.p + '/news?team=' + encodeURIComponent(t.id) + '&limit=12').then(j => {
      const v = (j.articles || []).filter(a => a && a.headline && a.links && a.links.web && a.links.web.href).map(a => ({ id: 'espn:' + a.id, t: String(a.headline), d: String(a.description || ''), at: +new Date(a.published || a.lastModified) || 0,
        img: ((a.images || [])[0] || {}).url || '', url: String(a.links.web.href).replace(/^http:/, 'https:'), by: String(a.byline || ''), ty: a.type || '' })).sort((x, y) => y.at - x.at).slice(0, 10);
      NWM[k] = { at: Date.now(), v }; return v; }).catch(e => { delete NWM[k]; throw e; });
    NWM[k] = { ...(m || {}), p }; return p;
  }
  async function summary(g) {
    if (g.sp === 'r') return { team: [], players: null, lineups: null, plays: [], pre: { any: false, form: { h: [], a: [] }, h2h: [], inj: { h: [], a: [] }, lead: { h: [], a: [] } }, vids: [], an: { any: false, wp: null, shots: [], per: null }, at: Date.now(), none: true };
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
  const NAT = { France: 'France', Russia: 'Russie', Spain: 'Espagne', Germany: 'Allemagne', Italy: 'Italie', England: 'Angleterre', 'United Kingdom': 'Royaume-Uni', Scotland: 'Écosse', Wales: 'Pays de Galles', Ireland: 'Irlande', 'Northern Ireland': 'Irlande du Nord', Portugal: 'Portugal', Netherlands: 'Pays-Bas', Belgium: 'Belgique', Switzerland: 'Suisse', Austria: 'Autriche', Poland: 'Pologne', Croatia: 'Croatie', Serbia: 'Serbie', Slovenia: 'Slovénie', Denmark: 'Danemark', Sweden: 'Suède', Norway: 'Norvège', Finland: 'Finlande', Greece: 'Grèce', Turkey: 'Turquie', 'Türkiye': 'Turquie', Ukraine: 'Ukraine', Georgia: 'Géorgie', 'Czech Republic': 'Tchéquie', Czechia: 'Tchéquie', Hungary: 'Hongrie', Romania: 'Roumanie', Brazil: 'Brésil', Argentina: 'Argentine', Uruguay: 'Uruguay', Colombia: 'Colombie', Chile: 'Chili', Mexico: 'Mexique', 'United States': 'États-Unis', USA: 'États-Unis', Canada: 'Canada', Morocco: 'Maroc', Algeria: 'Algérie', Tunisia: 'Tunisie', Senegal: 'Sénégal', 'Ivory Coast': 'Côte d’Ivoire', "Cote d'Ivoire": 'Côte d’Ivoire', Cameroon: 'Cameroun', Ghana: 'Ghana', Nigeria: 'Nigeria', Mali: 'Mali', Guinea: 'Guinée', 'DR Congo': 'RD Congo', 'Congo DR': 'RD Congo', Egypt: 'Égypte', Japan: 'Japon', 'South Korea': 'Corée du Sud', 'Korea Republic': 'Corée du Sud', China: 'Chine', Australia: 'Australie', 'New Zealand': 'Nouvelle-Zélande', Lithuania: 'Lituanie', Latvia: 'Lettonie', Montenegro: 'Monténégro', 'Bosnia and Herzegovina': 'Bosnie-Herzégovine', Israel: 'Israël', Jamaica: 'Jamaïque', 'Dominican Republic': 'République dominicaine', 'South Sudan': 'Soudan du Sud', Bahamas: 'Bahamas' };
  async function athlete(lg, id) {
    const L = LG[lg]; if (!L) return null; const k = lg + ':' + id, m = aMem[k]; if (m && (m.p || Date.now() - m.at < 30 * 6e4)) return m.p || m.v;
    const base = B3 + L.p + '/athletes/' + id;
    const p = Promise.all([get(base), get(base + '/overview').catch(() => ({}))]).then(async ([j, o]) => {
      const a = j.athlete || {}, tm = a.team || {}, sp = L.sp, pos = a.position || {}, ab = pos.abbreviation || '';
      const St = o.statistics || {}, lab = St.labels || [], keep = KEEP[sp] || lab.slice(0, 7), idx = keep.map(x => lab.indexOf(x)).filter(i => i >= 0);
      const stats = { cols: idx.map(i => STL[lab[i]] || lab[i]), rows: (St.splits || []).filter(r => !/friendly/i.test(r.displayName || '')).slice(0, 3).map(r => ({ n: String(r.displayName || '').replace(/Regular Season/i, 'Saison régulière').replace(/Career/i, 'Carrière').replace(/^\d{4}-\d{2}\s*/, '').replace(/LALIGA|LaLiga/i, 'Liga').replace(/Champions League/i, 'Ligue des champions').replace(/Nations League/i, 'Ligue des nations').replace(/^\d{4}\s+/, '').replace(/^(UEFA|French|English|Spanish|Italian|German)\s+/i, '').replace(/Super Cup|Trophée des Champions/i, 'Supercoupe').replace(/Europa Conference League|Conference League/i, 'Ligue Conférence').replace(/Europa League/i, 'Ligue Europa').replace(/Coupe de France/i, 'Coupe de France').replace(/FA Cup/i, 'FA Cup').replace(/^Ligue des champions$/i, 'Ligue des champions'), v: idx.map(i => (r.stats || [])[i] || '–') })) };
      const GL = o.gameLog || {}, glS = ((GL.statistics || [])[0]) || {}, gl = glS.labels || [], gEv = GL.events || {}, gk = (KEEP[sp] ? KEEP[sp].filter(x => gl.includes(x)) : gl).filter(x => !/%/.test(x)).slice(0, 5);
      const log = (glS.events || []).slice(0, 5).map(x => { const e = gEv[x.eventId] || {}, op = e.opponent || {};
        return { id: x.eventId, d: e.gameDate ? +new Date(e.gameDate) : 0, at: e.atVs === '@' ? 'à' : 'contre', o: FR[op.displayName] || op.displayName || '', ologo: ((op.logos || [])[0] || {}).href || op.logo || '', res: e.gameResult === 'W' ? 'V' : e.gameResult === 'L' ? 'D' : e.gameResult === 'T' || e.gameResult === 'D' ? 'N' : '', sc: e.score || '', line: gk.map(c => ({ n: STL[c] || c, v: (x.stats || [])[gl.indexOf(c)] })).filter(c => c.v != null && c.v !== '' && !(sp === 's' && String(c.v) === '0')) }; });
      const v = { id: String(id), lg, sp, n: a.displayName || a.fullName || '', first: a.firstName || '', last: a.lastName || '', photo: (a.headshot || {}).href || '', pos: ((POSF[sp] || {})[ab]) || pos.displayName || '', num: a.jersey || '',
        team: FR[tm.displayName] || tm.displayName || '', teamId: String(tm.id || ''), teamLogo: ((tm.logos || [])[0] || {}).href || '', age: a.age || '', dob: a.displayDOB || '', nat: NAT[a.citizenship] || a.citizenship || '', h: cm(a.displayHeight), w: kg(a.displayWeight), stats, log, at: Date.now() };
      if (sp === 's' && !v.photo) { try { v.photo = await wikiPhoto(v.n, 's:' + id); v.wiki = !!v.photo; } catch (e) {} }
      aMem[k] = { at: Date.now(), v }; return v;
    }).catch(e => { if (m && m.v) { aMem[k] = { at: Date.now(), v: m.v }; return m.v; } delete aMem[k]; throw e; });
    aMem[k] = { ...(m || {}), p }; return p;
  }

  // v55 : photo d'un joueur de football (ESPN n'en a pas) : vignette de Wikipédia (fr puis en), vérifiée par le nom et la description.
  const PK = 'carnet-sport-photos-v1', pMem = {};
  async function wikiPhoto(n, id) {
    if (!n) return ''; const all = LS.g(PK, {}), c = all[id];
    if (c && Date.now() - c[1] < (c[0] ? 60 : 10) * 864e5) return c[0];
    if (pMem[id]) return pMem[id];
    const last = fold(String(n).split(' ').slice(-1)[0] || n).toLowerCase();
    const one = async (lang, q, re) => {
      const u = 'https://' + lang + '.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrlimit=4&gsrsearch=' + encodeURIComponent(q) + '&prop=pageimages|pageterms&piprop=thumbnail&pithumbsize=320&wbptterms=description';
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000);
      try { const r = await fetch(u, { signal: ctl.signal }); if (!r.ok) return ''; const j = await r.json(), P = Object.values((j.query || {}).pages || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
        const hit = P.find(x => x.thumbnail && fold(x.title || '').toLowerCase().includes(last) && re.test(((x.terms || {}).description || []).join(' ')));
        return hit ? hit.thumbnail.source : ''; } catch (e) { return ''; } finally { clearTimeout(to); }
    };
    return (pMem[id] = (async () => {
      let u = await one('fr', n + ' footballeur', /foot/i); if (!u) u = await one('en', n + ' footballer', /football|soccer/i);
      const a2 = LS.g(PK, {}); a2[id] = [u, Date.now()]; const ks = Object.keys(a2); if (ks.length > 300) ks.sort((x, y) => a2[x][1] - a2[y][1]).slice(0, ks.length - 300).forEach(k => delete a2[k]); LS.s(PK, a2); pMem[id] = null; return u;
    })());
  }

  // v55 : phases d'une compétition. Coupes (calendrier en étapes) : tours et confrontations (aller-retour cumulés) ;
  // NBA, NHL, NFL : tableau des playoffs (ceux de la saison passée tant que les nouveaux n'ont pas commencé) ; championnats : calendrier par mois.
  const RNDF = [[/^league phase$/i, 'Phase de ligue'], [/knockout round playoffs|^playoffs?$|play-?off round/i, 'Barrages'], [/round of 64/i, '32es de finale'], [/round of 32/i, '16es de finale'], [/^(rd|round) of 16$/i, 'Huitièmes de finale'], [/quarter/i, 'Quarts de finale'], [/semi/i, 'Demi-finales'], [/^final$/i, 'Finale'],
    [/^first round$/i, '1er tour'], [/^second round$/i, '2e tour'], [/^third round$/i, '3e tour'], [/^fourth round$/i, '4e tour'], [/^fifth round$/i, '5e tour'], [/^sixth round$/i, '6e tour'], [/^seventh round$/i, '7e tour'], [/^eighth round$/i, '8e tour'], [/^ninth round$/i, '9e tour'], [/group/i, 'Phase de groupes'], [/regular season/i, 'Saison régulière']];
  const rndFr = (x) => { x = String(x || '').trim(); const r = RNDF.find(([re]) => re.test(x)); return r ? r[1] : x; };
  const POR = (h) => { h = String(h || '').replace(/\s*-\s*Game\s*\d+.*$/i, '').trim(); let m;
    if ((m = /^(East|West)\s+(.*)$/i.exec(h))) { const cf = /east/i.test(m[1]) ? 'Est' : 'Ouest', r = m[2];
      return /play-?in/i.test(r) ? 'Play-in · ' + cf : /1st/i.test(r) ? cf + ' · 1er tour' : /2nd|semi/i.test(r) ? cf + ' · demi-finale' : /final/i.test(r) ? 'Finale de l’' + cf : cf + ' · ' + r; }
    if ((m = /^(AFC|NFC)\s+(.*)$/i.exec(h))) { const r = m[2]; return /wild/i.test(r) ? m[1] + ' · wild card' : /divisional/i.test(r) ? m[1] + ' · tour de division' : /champ/i.test(r) ? 'Finale ' + m[1] : m[1] + ' · ' + r; }
    if (/NBA Finals/i.test(h)) return 'Finale NBA'; if (/Stanley Cup/i.test(h)) return 'Finale de la Coupe Stanley'; if (/super bowl/i.test(h)) return h; if (/play-?in/i.test(h)) return 'Play-in';
    return h; };
  const phMem = {}, POK = 'carnet-sport-po-v1';
  async function phases(lg) {
    const L = LG[lg]; if (!L || L.solo || L.sp === 'r') return { kind: 'none' }; const m = phMem[lg]; if (m && (m.p || Date.now() - m.at < 6 * 36e5)) return m.p || m.v;
    const p = get(B + L.p + '/scoreboard').then(j => { const Lg = (j.leagues || [])[0] || {}, se = Lg.season || {}, cal = Lg.calendar || [], now = Date.now();
      let v;
      if (L.sp !== 's') v = { kind: 'po', year: +se.year || new Date().getFullYear(), sp: L.sp };
      else if (Lg.calendarType === 'list' && cal[0] && (cal[0].entries || []).length > 1) {
        const st = cal[0].entries.map(e => ({ k: String(e.value), n: rndFr(e.label), from: +new Date(e.startDate), to: +new Date(e.endDate) }));
        let cur = st.findIndex(x => now >= x.from && now < x.to); if (cur < 0) cur = st.findIndex(x => x.from > now); if (cur < 0) cur = st.length - 1;
        v = { kind: 'cup', stages: st, cur, season: se.displayName || '' };
      } else v = { kind: 'lg', season: se.displayName || '', from: +new Date(se.startDate) || 0, to: +new Date(se.endDate) || 0 };
      phMem[lg] = { at: Date.now(), v }; return v; }).catch(e => { delete phMem[lg]; throw e; });
    phMem[lg] = { p }; return p;
  }
  const yms = (from, to) => { const out = []; const d = new Date(from); d.setDate(1); d.setHours(12, 0, 0, 0); while (+d <= to) { out.push(d.getFullYear() + pad(d.getMonth() + 1)); d.setMonth(d.getMonth() + 1); } return out; };
  // Confrontations d'un tour de coupe (matchs aller et retour réunis).
  function tiesOf(list) {
    const T = {}; list.forEach(g => { const k = [g.home.id, g.away.id].sort().join('-'); (T[k] = T[k] || []).push(g); });
    return Object.values(T).map(L => { L.sort((a, b) => a.t - b.t); const A = L[0].home, Bt = L[0].away; let a = 0, b = 0;
      const legs = L.map(g => { const sa = g.home.id === A.id ? g.home.score : g.away.score, sb = g.home.id === A.id ? g.away.score : g.home.score; if (g.st !== 'pre') { a += +sa || 0; b += +sb || 0; } return { key: g.key, t: g.t, st: g.st, txt: g.txt, day: g.day, sa, sb, homeA: g.home.id === A.id, g }; });
      const done = L.every(g => g.st === 'post'), last = L[L.length - 1], sw = last.series && last.series.win;
      let win = sw === A.id ? 'a' : sw === Bt.id ? 'b' : '';
      if (!win && done) { if (a !== b && L.length > 1) win = a > b ? 'a' : 'b'; else { const lw = last.home.win ? last.home.id : last.away.win ? last.away.id : ''; win = lw === A.id ? 'a' : lw === Bt.id ? 'b' : ''; } }
      return { k: L[0].key, A, B: Bt, legs, a, b, two: L.length > 1, done, live: L.some(g => g.st === 'in'), win, t: L[0].t, last: last.t };
    }).sort((x, y) => x.t - y.t);
  }
  async function stage(lg, st) {
    const L = LG[lg]; if (!L) return []; const R = await Promise.all(yms(st.from, st.to).map(y => month(lg, y).catch(() => [])));
    const list = [].concat(...R).filter(g => g.t >= st.from && g.t < st.to); const seen = {}; return tiesOf(list.filter(g => !seen[g.key] && (seen[g.key] = 1)));
  }
  // Playoffs NBA / NHL (avril à juin de l'année de la saison) ou NFL (janvier-février suivant).
  async function playoffs(lg, year) {
    const L = LG[lg]; if (!L) return null; const nfl = L.sp === 'f', now = Date.now();
    const range = (y) => nfl ? [+new Date(y + 1, 0, 1), +new Date(y + 1, 1, 28)] : [+new Date(y, 3, 10), +new Date(y, 5, 30)];
    let y = year, [f, t] = range(y); if (now < f) { y--; [f, t] = range(y); }
    const ck = lg + '|' + y, all = LS.g(POK, {}); if (all[ck] && t < now - 864e5) return all[ck];
    const R = await Promise.all(yms(f, Math.min(t, now + 864e5)).map(x => month(lg, x).catch(() => [])));
    const list = [].concat(...R).filter(g => g.stype === 3 && !/pro bowl/i.test(g.note)), RD = {};
    list.forEach(g => { const r = POR(g.note); (RD[r] = RD[r] || []).push(g); });
    const rounds = Object.entries(RD).map(([n, gs]) => { const T = {}; gs.forEach(g => { const k = [g.home.id, g.away.id].sort().join('-'); (T[k] = T[k] || []).push(g); });
      const series = Object.values(T).map(L2 => { L2.sort((a, b) => a.t - b.t); const lst = L2[L2.length - 1], first = L2[0], A = first.home.rec >= first.away.rec ? first.home : first.away, Bt = A === first.home ? first.away : first.home;
        const s = lst.series, wa = s ? s.w[A.id] | 0 : (lst.home.id === A.id ? lst.home.win : lst.away.win) ? 1 : 0, wb = s ? s.w[Bt.id] | 0 : (lst.home.id === Bt.id ? lst.home.win : lst.away.win) ? 1 : 0;
        const done = s ? s.done : lst.st === 'post', win = done ? (s && s.win ? (s.win === A.id ? 'a' : 'b') : wa > wb ? 'a' : wb > wa ? 'b' : '') : '';
        const one = L2.length === 1 && !s;
        return { k: first.key, A, B: Bt, wa, wb, done, win, one, live: L2.some(g => g.st === 'in'), games: L2.map(g => ({ key: g.key, t: g.t, st: g.st, txt: g.txt, hs: g.home.score, as: g.away.score, h: g.home.abbr, a: g.away.abbr, g })), t: first.t };
      }).sort((a, b) => a.t - b.t);
      return { n, series, t: Math.min(...gs.map(g => g.t)) }; }).sort((a, b) => a.t - b.t || a.n.localeCompare(b.n));
    const v = { year: y, label: nfl ? 'Playoffs ' + y + '-' + String(y + 1).slice(2) : 'Playoffs ' + y, rounds, past: t < now };
    if (v.past && rounds.length) { const a2 = LS.g(POK, {}); a2[ck] = v; LS.s(POK, a2); }
    return v;
  }


  // v59 : recherche ESPN (/apis/search/v2?query=) : joueurs, tous sports. Les équipes sont cherchées dans Carnet (teams() de chaque compétition).
  // Football : l'adresse d'un joueur marche avec n'importe quel championnat (fra.1 par défaut si sa compétition n'est pas dans LG).
  const qMem = {};
  async function search(q) {
    q = String(q || '').trim(); if (q.length < 2) return { players: [] }; const k = q.toLowerCase(), m = qMem[k];
    if (m && (m.p || Date.now() - m.at < 10 * 6e4)) return m.p || m.v;
    const SPX = { soccer: 's', basketball: 'b', hockey: 'h', football: 'f', rugby: 'r' };
    const p = get('https://site.api.espn.com/apis/search/v2?query=' + encodeURIComponent(q) + '&limit=15').then(j => {
      const R = j.results || [], of = (t) => ((R.find(r => r.type === t) || {}).contents || []);
      const lgOf = (c) => { const sl = String(c.defaultLeagueSlug || ''), sp = SPX[c.sport]; if (LG[sl] && !LG[sl].solo) return sl; if (sp === 's' && !/\.w\.|women|nwsl|wsl/i.test(sl)) return 'fra.1'; return ''; };
      const players = of('player').map(c => { const lg = lgOf(c), id = (String(c.uid || '').match(/a:(\d+)/) || [])[1]; if (!lg || !id) return null;
        return { lg, sp: LG[lg].sp, id, n: c.displayName || '', team: FR[c.subtitle] || c.subtitle || '', comp: LG[c.defaultLeagueSlug] ? LG[c.defaultLeagueSlug].n : '', photo: ((c.image || {}).default) || '' }; }).filter(Boolean);
      const v = { players, at: Date.now() }; qMem[k] = { at: Date.now(), v }; return v;
    }).catch(e => { delete qMem[k]; throw e; });
    qMem[k] = { p }; return p;
  }

  window.CarnetScores = Object.assign(api, { LEAGUES, LG, teams, day, games, find, arts, name, pats, ymd, standings, schedule, full, teamArts, summary, roster, EU, CUPS, US, SPN, month, agenda, f1, tennis, athlete, wikiPhoto, phases, stage, playoffs, rndFr, leaders, news, search });
})();
