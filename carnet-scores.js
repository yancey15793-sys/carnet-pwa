/* Carnet — scores (v49, classements et calendriers v52). Résultats des équipes suivies : NBA, Premier League, Liga, Serie A, Bundesliga, Ligue 1, Ligue des champions.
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
    { k: 'uefa.champions', p: 'soccer/uefa.champions', n: 'Ligue des champions', sp: 's' }
  ];
  const LG = {}; LEAGUES.forEach(l => { LG[l.k] = l; });
  const TK = 'carnet-sport-teams-v1';

  // Noms français (affichage) et autres façons de les écrire dans la presse (recherche des articles).
  const FR = {
    'Barcelona': 'FC Barcelone', 'Internazionale': 'Inter Milan', 'Sevilla': 'FC Séville', 'Atlético Madrid': 'Atlético de Madrid', 'Valencia': 'Valence CF',
    'Athletic Club': 'Athletic Bilbao', 'Deportivo': 'La Corogne', 'Hamburg SV': 'Hambourg', 'FC Cologne': 'FC Cologne', 'Sporting CP': 'Sporting Portugal',
    'Bayern Munich': 'Bayern Munich', 'Napoli': 'Naples', 'AEK Athens': 'AEK Athènes', 'Slavia Prague': 'Slavia Prague', 'Le Havre AC': 'Le Havre'
  };
  const AKA = {
    'Paris Saint-Germain': ['psg', 'paris sg', 'paris saint germain'], 'Marseille': ['om', 'olympique de marseille'], 'Lyon': ['ol', 'olympique lyonnais'],
    'AS Monaco': ['asm', 'monaco'], 'Lille': ['losc'], 'Lens': ['rc lens', 'racing club de lens'], 'Stade Rennais': ['rennes', 'stade rennais'], 'Nice': ['ogc nice'],
    'Barcelona': ['barca', 'barcelone', 'fc barcelone'], 'Real Madrid': ['real madrid', 'merengue'], 'Atlético Madrid': ['atletico', 'atletico madrid', 'atletico de madrid'],
    'Bayern Munich': ['bayern', 'bayern munich'], 'Borussia Dortmund': ['dortmund', 'bvb'], 'Bayer Leverkusen': ['leverkusen'],
    'Internazionale': ['inter', 'inter milan'], 'AC Milan': ['ac milan'], 'Juventus': ['juventus', 'juve'], 'Napoli': ['naples', 'napoli'],
    'Manchester City': ['manchester city', 'man city'], 'Manchester United': ['manchester united', 'man utd', 'man united'], 'Tottenham Hotspur': ['tottenham', 'spurs'],
    'Arsenal': ['arsenal', 'gunners'], 'Liverpool': ['liverpool', 'reds'], 'Chelsea': ['chelsea'], 'Newcastle United': ['newcastle']
  };
  // Mots qui disent « c'est du sport » quand le nom seul est un mot courant (Nice, Lens, Heat, Jazz…).
  const CTX = {
    b: [' nba ', ' basket', ' playoffs ', ' panier', ' rebonds ', ' passes decisives ', ' wembanyama '],
    s: [' foot', ' ligue 1 ', ' ligue des champions ', ' champions league ', ' premier league ', ' liga ', ' serie a ', ' bundesliga ', ' match ', ' but ', ' buts ', ' entraineur ', ' mercato ', ' penalty ', ' attaquant ', ' gardien ', ' victoire ', ' defaite ', ' nul ']
  };

  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const nz = (s) => ' ' + fold(s).toLowerCase().replace(/[^a-z0-9œ]+/g, ' ').trim() + ' ';
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate());
  const hm = (t) => { const d = new Date(t), m = d.getMinutes(); return d.getHours() + ' h' + (m ? ' ' + pad(m) : ''); };
  const LS = { g: (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, s: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const name = (t) => FR[t.full || t.displayName] || t.full || t.displayName || t.name || '';
  const short = (t) => { const f = t.full || t.displayName || ''; if (FR[f] && FR[f].length <= 14) return FR[f]; return t.short || t.shortDisplayName || f; };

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
        .map(t => ({ ...t, fr: name(t), sh: short(t) })).sort((a, b) => fold(a.fr).localeCompare(fold(b.fr)));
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
      if (sp === 'b') { if (/END_PERIOD/.test(nm)) return { st, txt: 'Fin ' + (p > 4 ? 'prol.' : 'QT' + p) }; return { st, txt: (p > 4 ? 'Prol.' + (p > 5 ? ' ' + (p - 4) : '') : 'QT' + p) + ' · ' + (s.displayClock || '') }; }
      if (/SHOOTOUT/.test(nm)) return { st, txt: 'Tirs au but' };
      return { st, txt: String(s.displayClock || ty.shortDetail || '').replace(/'/g, '’') };
    }
    let x = ''; if (sp === 'b' && p > 4) x = ' · prol.'; else if (/PEN|SHOOTOUT/.test(nm) || /pen/i.test(ty.shortDetail || '')) x = ' · t.a.b.'; else if (/AET|EXTRA/.test(nm) || /AET/.test(ty.shortDetail || '')) x = ' · a.p.';
    return { st: 'post', txt: 'Terminé' + x };
  }

  const LEAD = { points: 'Points', rebounds: 'Rebonds', assists: 'Passes déc.' };
  function norm(ev, lg) {
    const L = LG[lg], c = (ev.competitions || [])[0] || {}, S = status(ev, L.sp);
    const side = (x) => { const t = x.team || {}, o = { id: String(t.id), full: t.displayName, short: t.shortDisplayName, abbr: t.abbreviation, logo: t.logo || '', color: t.color || '' };
      return { ...o, fr: name(o), sh: short(o), score: x.score != null && x.score !== '' ? String(x.score) : '', win: !!x.winner, rec: ((x.records || [])[0] || {}).summary || '', lines: (x.linescores || []).map(l => l.value != null ? Math.round(l.value) : l.displayValue),
        lead: (x.leaders || []).filter(l => LEAD[l.name] && l.leaders && l.leaders[0]).map(l => ({ cat: LEAD[l.name], who: (l.leaders[0].athlete || {}).displayName || '', v: l.leaders[0].displayValue || '' })), sh_: x.shootoutScore };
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
    if (m && (m.p || Date.now() - m.at < (m.live ? 20e3 : 60e3))) return m.p || m.list;
    const p = get(B + L.p + '/scoreboard?dates=' + d).then(j => { let list; try { list = (j.events || []).map(e => norm(e, lg)); } catch (e) { api.lastErr = 'lecture : ' + why(e); throw e; } dMem[k] = { at: Date.now(), list, live: list.some(g => g.st === 'in') }; return list; })
      .catch(e => { if (m && m.list) { dMem[k] = { ...m, at: Date.now() }; return m.list; } delete dMem[k]; throw e; });
    dMem[k] = { ...(m || {}), p }; return p;
  }

  // Matchs des équipes suivies, de hier matin à demain soir. list = [{ lg, sp, id }].
  async function games(list, o) {
    o = o || {}; const now = Date.now(), from = now - (o.back || 36) * 36e5, to = now + (o.ahead || 20) * 36e5;
    const want = new Set((list || []).map(t => t.sp + ':' + t.id)), lgs = new Set();
    (list || []).forEach(t => { lgs.add(t.lg); if (t.sp === 's') lgs.add('uefa.champions'); });
    if (!lgs.size) return { list: [], err: false };
    const days = []; for (let t = from; t <= to + 864e5; t += 864e5) { const d = ymd(new Date(t)); if (!days.includes(d)) days.push(d); }
    // ESPN range les journées sur l'heure de New York : la veille couvre les matchs NBA de la nuit.
    const dd = [ymd(new Date(from - 864e5)), ...days];
    let err = 0, n = 0; const seen = {}, out = [];
    await Promise.all([...lgs].flatMap(lg => dd.map(d => day(lg, d).then(gs => { n++; gs.forEach(g => { if (seen[g.key]) return; if (!want.has(g.sp + ':' + g.home.id) && !want.has(g.sp + ':' + g.away.id)) return; if (g.t < from || g.t > to) return; seen[g.key] = 1; out.push(g); }); }).catch(() => { err++; }))));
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
  const GRP = { 'Eastern Conference': 'Conférence Est', 'Western Conference': 'Conférence Ouest', 'League Phase': 'Phase de ligue' };
  async function standings(lg) {
    const L = LG[lg]; if (!L) return null; const m = sMem[lg];
    if (m && (m.p || Date.now() - m.at < 10 * 6e4)) return m.p || m.v;
    const p = get(B2 + L.p + '/standings').then(j => {
      const kids = j.children && j.children.length ? j.children : [j];
      const groups = kids.map(c => {
        const rows = (((c.standings || {}).entries) || []).map(e => {
          const t = e.team || {}, S = {}; (e.stats || []).forEach(x => { S[x.name] = x.displayValue != null ? x.displayValue : x.value; });
          const o = { id: String(t.id), full: t.displayName, short: t.shortDisplayName, abbr: t.abbreviation, logo: ((t.logos || [])[0] || {}).href || '' };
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
    const lgs = t.sp === 'b' ? ['nba'] : [t.lg, 'uefa.champions'].filter((x, i, a) => LG[x] && a.indexOf(x) === i);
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

  window.CarnetScores = Object.assign(api, { LEAGUES, LG, teams, day, games, find, arts, name, pats, ymd, standings, schedule, full, teamArts });
})();
