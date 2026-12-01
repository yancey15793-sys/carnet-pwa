/* Carnet · Histoires — « ce qui est nouveau pour toi » (29 oct. 2026).
   Sur CarnetAccueil (vrais flux). Histoire = articles regroupés sur 48 h (≥ 2 articles).
   Su = ouvert, noté (« C'est noté »), ou vu lors de 2 passages ; en mode simulé, aussi tout ce qui précède le dernier passage.
   Questions : Carnet (IA si dispo, sinon règles) + lecteur (LS). IA : phrase « neuf », « tu sais », questions, angles, réponses. */
(function () {
  if (window.CarnetHistoires) return;
  const LSG = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
  const LSS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const K = { known: 'carnet-hist-known-v1', views: 'carnet-hist-views-v2', qs: 'carnet-hist-q-v1', ai: 'carnet-hist-ai-v2' };
  const S = { subs: new Set(), base: null, model: null, mode: 'sim', aiOn: true, aiState: 'off', busy: false, fail: {},
    known: LSG(K.known, {}), views: LSG(K.views, {}), qs: LSG(K.qs, []), ai: LSG(K.ai, {}) };
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const STOP = new Set('alors avant avoir cette celle ceux dans depuis elles entre etre etait fait faire leurs mais meme nous pour plus sans selon sont sous tous tout toute toutes tres vous apres aussi autre autres comme encore quand quoi deux trois quatre dont lors contre face vers chez peut doit veut ainsi notre votre leur quel quelle quels quelles enfin cela ceci voici voila pourquoi comment combien donc parce juste moins bien premier premiere nouvelle nouveau nouvelles nouveaux grand grande grands grandes petit petite direct video photos ligne heure heures jours annee annees fois seront sera va-t-il est-ce coalition election elections electoral electorale majorite victoire pouvoir gouvernement droite gauche extreme politique politiques president presidente ministre ministres premier parti partis opposition scrutin campagne candidat national nationale international internationale janvier fevrier avril juillet septembre octobre novembre decembre lundi mardi mercredi jeudi vendredi samedi dimanche millions milliards personnes france francais francaise monde pays semaine prochain prochaine dernier derniere moment toujours jamais'.split(' '));
  const toks = (t) => norm(t).split(/[^a-z0-9]+/).filter(w => w.length >= 5 && !STOP.has(w));
  const strip = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const DIR = /^\s*(?:en\s+direct|direct|live|vid[ée]o|info|alerte|urgent)\s*[,:\-–—|]\s*/i;
  const undirect = (t) => String(t || '').replace(DIR, '');
  const unlabel = (t) => cap(undirect(t).replace(/^\s*[^:«»"“”?!]{3,34}?\s*:\s+(?=\S)/, '').trim());
  const proper = (t) => { const o = new Set(); const ws = undirect(t).split(/\s+/); ws.forEach((w, i) => { const c = w.replace(/^[«"“'(\[]+|[»"”'),.;:!?\]]+$/g, ''); if (!c || i === 0 || /[:.!?]$/.test(ws[i - 1] || '')) return; if (/^[A-ZÀ-Ý][a-zà-ÿ’']{3,}$/.test(c) || /^[A-ZÀ-Ý][a-zà-ÿ’']{2,}(?:-[A-ZÀ-Ý][a-zà-ÿ’']+)+$/.test(c)) toks(c).forEach(x => { if (!GENT.test(x) && !GENW.has(x)) o.add(x); }); }); return o; };
  const GENT = /(?:aine?s?|aise?s?|iens?|iennes?|oise?s?|eens?|eennes?|ique?s?|istes?)$/;
  const GENW = new Set('etats unis unies royaume union europe europeen europeenne occident orient nord ouest centre maison blanche nations armee police justice etat ville region place'.split(' '));
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const visitNow = () => { if (S.base && S.base.visit) return S.base.visit; const v = LSG('carnet-accueil-visits-v1', []); return v.length ? v[v.length - 1] : 0; };
  const JA = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  const when = (t) => { const d = new Date(t), t0 = new Date(); t0.setHours(0, 0, 0, 0); const h = d.getHours() + ' h ' + String(d.getMinutes()).padStart(2, '0'); return t >= +t0 ? h : t >= +t0 - 864e5 ? 'hier, ' + h : JA[d.getDay()] + ' ' + h; };
  const RULES = [
    [/vote|adopt|scrutin|motion|censure|49\.3/i, 'Le texte passera-t-il le vote final ?'],
    [/grève|syndicat|préavis/i, 'Un accord sera-t-il trouvé avant la grève ?'],
    [/tempête|vigilance|rafale|inondation|crue/i, 'Quel bilan après le passage de la tempête ?'],
    [/\brègles?\b|\bloi\b|\bact\b|cnil|consultation|régulation|directive/i, 'Qu’est-ce qui change, et à partir de quand ?'],
    [/\baide\b|fonds|milliard|financ/i, 'Qui paie, et combien ?'],
    [/procès|enquête|tribunal|justice|mis en examen/i, 'Que va décider la justice ?'],
    [/élection|candidat|sondage|primaire/i, 'Qui sera candidat ?'],
    [/guerre|frappe|offensive|cessez|armée/i, 'Un cessez-le-feu est-il possible ?'],
    [/match|finale|ligue|champion|coupe/i, 'Quel est le prochain rendez-vous ?'],
    [/\btaux\b|inflation|hausse|baisse/i, 'Combien de temps cela va-t-il durer ?']
  ];
  const RARE = ['tc', 'ci', 'nu'];
  /* Papiers fourre-tout (forum, récap, questions multiples) : jamais dans une histoire, ils relient des sujets sans rapport. */
  const ROUND = /^(?:forum|mailbag|newsletter|podcast|récap|recap|le récap|le point|en bref|revue de presse|live|direct|questions?-réponses|q&a)\b|ce qu.il faut (?:retenir|savoir)|tout ce qu.il faut savoir|power rankings?|notes? des joueurs|player ratings|takeaways|things we learned|ce que nous avons appris|leçons|enseignements|\b(?:\d+|cinq|dix|trois|quatre|six|sept|huit) (?:choses|questions|leçons|points|enseignements|joueurs|matchs|transferts)\b/i;
  const ROUND2 = /infos? (?:à|a) retenir|\bà retenir\b|l.essentiel (?:de|du|des)|les infos? du (?:jour|week-end|weekend|soir|matin)|\b(?:\d+|cinq|trois|quatre|six|sept|huit|dix) infos?\b|ce qu.il s.est passé|on vous résume|en un coup d.œil|the briefing|morning briefing|what we know|ce que l.on sait/i;
  const roundup = (t) => { const u = undirect(t); return ROUND.test(u) || ROUND2.test(u) || (String(t).match(/\?/g) || []).length >= 2 || /^[^:]{0,90}(?:,[^,]{2,60}){2,}(?:…|\.\.\.)/.test(u) || (/(?:…|\.\.\.)/.test(u) && (u.split('…')[0].match(/,/g) || []).length >= 2); };
  const BADL = /^\d|janvier|fevrier|mars\b|avril|mai\b|juin|juillet|aout|septembre|octobre|novembre|decembre|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|^(en direct|direct|live|video|info|exclusif|temoignages?|reportage|entretien|analyse|tribune|recit|enquete|chronique|edito|portrait|podcast|decryptage|infographie|carte|question|le point|en bref|breve|alerte|urgent)$/;

  function cluster(arts) {
    const df = {};
    arts.forEach(a => { a.tt = new Set(toks(undirect(a.t))); a.tp = proper(a.t); a.td = new Set(toks(a.t + ' ' + strip(a.d).slice(0, 200))); a.td.forEach(w => { df[w] = (df[w] || 0) + 1; }); });
    const lim = Math.max(4, arts.length * 0.06);
    /* n = mots rares du titre de a présents dans titre/chapô de x ; p = noms propres rares communs aux DEUX titres */
    const one = (a, x) => { let n = 0, p = 0; a.tt.forEach(w => { if (df[w] <= lim && x.td.has(w)) { n++; if ((a.tp.has(w) || x.tp.has(w)) && x.tt.has(w)) p++; } }); return [p ? n : 0, p]; };
    /* Lien entre deux articles : ≥ 2 mots rares partagés dont un nom propre ; même source = ≥ 2 noms propres rares partagés (sinon deux papiers d'un même média sur le même championnat se mélangent). */
    const link = (a, x) => { const u = one(a, x), v = one(x, a); return Math.max(u[0], v[0]) >= 2 && (a.s !== x.s || Math.max(u[1], v[1]) >= 2); };
    const cl = [];
    arts.forEach(a => {
      let best = null, bs = 0;
      cl.forEach(c => { const hits = c.arts.filter(x => link(a, x)).length; if (hits >= Math.max(1, Math.ceil(c.arts.length / 2)) && hits > bs) { bs = hits; best = c; } });
      if (best) best.arts.push(a); else cl.push({ arts: [a] });
    });
    const top3 = (c) => { const w = {}; c.arts.forEach(a => a.tt.forEach(x => { if (df[x] <= lim) w[x] = (w[x] || 0) + 1; })); return Object.entries(w).sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1)).slice(0, 3).map(e => e[0]); };
    const isP = (c, w) => c.arts.some(a => a.tp.has(w));
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < cl.length && !merged; i++) for (let j = i + 1; j < cl.length && !merged; j++) {
        const ti = top3(cl[i]), tj = top3(cl[j]), sh = ti.filter(w => tj.includes(w)), shP = sh.filter(w => isP(cl[i], w) || isP(cl[j], w)).length;
        const one1 = new Set(cl[i].arts.concat(cl[j].arts).map(a => a.s)).size === 1;
        const cross = cl[i].arts.reduce((n, a) => n + cl[j].arts.filter(x => link(a, x)).length, 0);
        if (sh.length >= 2 && shP >= (one1 ? 2 : 1) && cross >= Math.ceil(Math.min(cl[i].arts.length, cl[j].arts.length) / 2)) { cl[i].arts = cl[i].arts.concat(cl[j].arts); cl.splice(j, 1); merged = true; }
      }
    }
    return cl;
  }
  function labelOf(xs) {
    const f = {};
    xs.forEach(a => { const m = undirect(a.t).match(/^\s*([^:«»"“”?!]{3,32}?)\s*:\s+\S/); if (m) { const k = m[1].trim(), kk = norm(k); if (BADL.test(kk)) return; f[kk] = f[kk] || { k, n: 0 }; f[kk].n++; } });
    const b = Object.values(f).sort((x, y) => y.n - x.n)[0];
    if (b) return cap(b.k);
    const w = {}; xs.forEach(a => a.tt.forEach(x => { w[x] = (w[x] || 0) + 1; }));
    const top = Object.entries(w).sort((x, y) => y[1] - x[1])[0];
    if (!top) return cap(xs[0].t.split(' ').slice(0, 3).join(' '));
    for (const a of xs) { const m = undirect(a.t).split(/[^A-Za-zÀ-ÿ0-9’'-]+/).find(x => norm(x) === top[0]); if (m) return cap(m); }
    return cap(top[0]);
  }
  function applyAI(s, r) {
    if (r.meme === false || r.meme === 'false') { s.split = true; return; }
    const idx = {}; s.arts.forEach((a, i) => { idx['a' + (i + 1)] = a; });
    const rep = (x) => x && idx[x.id] ? { a: idx[x.id], r: String(x.r || '') } : null;
    if (r.nom && String(r.nom).length <= 34) s.label = String(r.nom).replace(/\.$/, '');
    if (r.sais && s.kn.length) s.sais = r.sais;
    if (r.neuf && s.nw.length) s.fait = r.neuf;
    if (Array.isArray(r.questions) && r.questions.length) s.cq = r.questions.filter(q => q && q.q).slice(0, 2).map(q => ({ q: q.q, rep: rep(q.rep) }));
    if (Array.isArray(r.angles)) s.angles.forEach(g => { const x = r.angles.find(y => y && norm(y.source) === norm(g.a.src)); if (x && x.angle) g.angle = x.angle; });
    if (Array.isArray(r.lecteur)) s.uq.forEach(u => { const x = r.lecteur.find(y => y && norm(y.q) === norm(u.q)); const rr = x && rep(x.rep); if (rr) u.rep = rr; });
    s.ai = true;
  }

  function build() {
    const m = S.base; if (!m) return null;
    const now = Date.now(), d9 = new Date(); d9.setHours(9, 0, 0, 0);
    const prev = S.mode === 'sim' ? Math.min(m.prev, now - 5 * 36e5, new Date().getHours() >= 12 ? +d9 : Infinity) : m.prev;
    const known = (a) => !!(S.known[a.id] || a.read || (S.views[a.id] || []).length >= 2 || (S.mode === 'sim' && a.date <= prev));
    const arts = m.arts.filter(a => a.h < 48 && a.t);
    const stories = cluster(arts.filter(a => !roundup(a.t))).filter(c => c.arts.length >= 2).map(c => {
      const xs = c.arts.slice().sort((a, b) => a.date - b.date);
      xs.forEach(a => { a.k = known(a); });
      const srcs = [...new Set(xs.map(a => a.s))], kn = xs.filter(a => a.k), nw = xs.filter(a => !a.k);
      const w = {}; xs.forEach(a => a.td.forEach(x => { w[x] = (w[x] || 0) + 1; }));
      const ktk = Object.entries(w).sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1)).slice(0, 8).map(e => e[0]);
      const txt = xs.map(a => a.t + ' ' + strip(a.d)).join(' ');
      let cq = RULES.filter(r => r[0].test(txt)).slice(0, 2).map(r => ({ q: r[1], rep: null }));
      if (!cq.length) cq = [{ q: 'Quelle est la suite ?', rep: null }];
      const lastNew = nw[nw.length - 1], lastKn = kn[kn.length - 1];
      return { key: ktk.slice(0, 3).sort().join('-'), ktk, label: labelOf(xs), arts: xs, kn, nw, srcs, newN: nw.length,
        score: srcs.length * 3 + xs.length - Math.min(...xs.map(a => a.h)) * 0.12,
        lead: nw.slice().reverse().find(a => a.img) || xs.slice().reverse().find(a => a.img) || xs[xs.length - 1],
        fait: lastNew ? unlabel(lastNew.t) : null, sais: lastKn ? unlabel(lastKn.t) : null, cq, uq: [],
        angles: srcs.slice(0, 4).map(sid => { const a = xs.slice().reverse().find(x => x.s === sid); return { a, angle: unlabel(a.t) }; }), ai: false };
    }).sort((a, b) => b.score - a.score).slice(0, 8);
    S.qs.forEach(q => {
      let best = null, bs = 0;
      stories.forEach(s => { const n = q.tk.filter(w => s.ktk.includes(w)).length + (q.key === s.key ? 3 : 0); if (n > bs) { bs = n; best = s; } });
      if (!best || bs < 2) return;
      const qt = toks(q.q), hit = best.arts.find(a => a.date > q.at && qt.some(w => a.td.has(w)));
      best.uq.push({ id: q.id, q: q.q, at: q.at, rep: hit ? { a: hit, r: unlabel(hit.t), piste: true } : null });
    });
    stories.forEach(s => {
      s.sig = hash(s.arts.map(a => a.id + (a.k ? '+' : '-')).join(',') + '|' + s.uq.map(u => u.id).join(','));
      const r = S.aiOn && S.ai[s.sig]; if (r) applyAI(s, r);
      s.answers = s.cq.concat(s.uq).filter(q => q.rep && !q.rep.a.k).length;
    });
    for (let i = stories.length - 1; i >= 0; i--) if (stories[i].split) stories.splice(i, 1);
    const ids = new Set(); stories.forEach(s => s.arts.forEach(a => ids.add(a.id)));
    const out = m.arts.filter(a => !ids.has(a.id) && a.h < 48), used = new Set();
    const pick = (xs) => { const a = xs.find(x => !used.has(x.id)); if (a) used.add(a.id); return a; };
    const rot = (xs) => { const n = xs.length; if (!n) return xs; const k = (m.visitsToday || 0) % n; return xs.slice(k).concat(xs.slice(0, k)); };
    const longA = pick(out.slice().sort((p, q) => strip(q.body).length - strip(p.body).length).slice(0, 4));
    const rareA = pick(rot(out.filter(a => RARE.includes(a.s)).sort((p, q) => q.date - p.date)));
    const calmA = pick(rot(out.filter(a => a.h > 3).sort((p, q) => q.date - p.date)));
    const explore = [
      longA && { k: 'LE LONG FORMAT', line: 'Le texte le plus fouillé de tes sources depuis hier.', a: longA },
      rareA && { k: 'SOURCE PEU LUE', line: 'Tu ouvres rarement ' + rareA.src + '.', a: rareA },
      calmA && { k: 'PASSÉ INAPERÇU', line: 'Une seule source en a parlé, il y a ' + Math.max(1, Math.round(calmA.h)) + ' h.', a: calmA }
    ].filter(Boolean);
    return { now, prev, real: m.real, loading: m.loading, stories, explore, loose: out.slice().sort((a, b) => b.date - a.date).slice(0, 10), fluxN: m.arts.filter(a => a.date > prev).length, mode: S.mode, aiState: S.aiState,
      movedN: stories.filter(s => s.newN).length, openQ: stories.reduce((n, s) => n + s.cq.concat(s.uq).filter(q => !q.rep).length, 0) };
  }

  const canAI = () => { try { const L = localStorage; return !!((window.claude && window.claude.complete) || L.getItem('carnet.groqProxy') || L.getItem('carnet.groqKey')); } catch (e) { return false; } };
  async function callAI(prompt) {
    const L = localStorage, proxy = L.getItem('carnet.groqProxy'), key = L.getItem('carnet.groqKey');
    if (!proxy && !key) return window.claude.complete(prompt);
    const r = await fetch(proxy || 'https://api.groq.com/openai/v1/chat/completions', { method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(proxy ? {} : { Authorization: 'Bearer ' + key }) },
      body: JSON.stringify({ ...(m => ({ model: m, ...(/^openai\/gpt-oss/.test(m) ? { reasoning_effort: 'low' } : {}) }))(L.getItem('carnet.groqModel') || 'openai/gpt-oss-120b'), temperature: 0.3, messages: [{ role: 'user', content: prompt }] }) });
    if (!r.ok) throw new Error('Groq ' + r.status);
    const j = await r.json(); return (j.choices && j.choices[0] && j.choices[0].message.content) || '';
  }
  function promptOf(s) {
    const line = (a, i) => '- a' + (i + 1) + ' (' + when(a.date) + ', ' + a.src + ') ' + a.t + (a.d ? ' — ' + strip(a.d).slice(0, 220) : '');
    const kn = s.arts.map((a, i) => a.k ? line(a, i) : null).filter(Boolean), nw = s.arts.map((a, i) => !a.k ? line(a, i) : null).filter(Boolean);
    return 'Tu aides le lecteur d’une appli de flux RSS. Voici une histoire d’actualité, en articles datés de ses propres sources.\n'
      + 'Déjà connus du lecteur :\n' + (kn.join('\n') || '(aucun : toute l’histoire est nouvelle pour lui)') + '\n'
      + 'Nouveaux pour lui :\n' + (nw.join('\n') || '(aucun : il est à jour, laisse "neuf" vide)') + '\n'
      + (s.uq.length ? 'Questions posées par le lecteur :\n' + s.uq.map(u => '- ' + u.q).join('\n') + '\n' : '')
      + 'Réponds UNIQUEMENT par un objet JSON, en français, sans markdown :\n'
      + '{"meme":true si tous les articles racontent le même événement ou le même fil précis, false sinon (deux matchs différents, deux sujets d’un même championnat ou d’un même domaine = false),"nom":"nom court de l’histoire, 2 ou 3 mots, 24 caractères max, sans point","sais":"ce que le lecteur sait déjà, une phrase de 20 mots max (vide si aucun article connu)","neuf":"le fait nouveau pour lui, une phrase forte de 16 mots max, au présent","questions":[{"q":"question concrète encore ouverte ou tranchée par un article nouveau, 10 mots max","rep":null}],"lecteur":[{"q":"question du lecteur recopiée","rep":null}],"angles":[{"source":"nom exact de la source","angle":"ce que cette source apporte, 12 mots max"}]}\n'
      + 'Règles : 2 questions maximum ; "rep" vaut null ou {"id":"a3","r":"réponse en 14 mots max"} si un article y répond vraiment ; une entrée "angles" par source (4 max) ; n’invente aucun fait absent des articles : "neuf" et "sais" reprennent seulement ce qui est écrit dans les titres et chapôs (aucun chiffre, score ou détail en plus) ; "nom" désigne l’événement commun, pas une équipe ou un domaine.';
  }
  const parse = (t) => { const s = String(t || ''), i = s.indexOf('{'), j = s.lastIndexOf('}'); if (i < 0 || j <= i) return null; try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; } };
  function queueAI() {
    if (!S.model || S.busy) return;
    if (!S.aiOn || !canAI()) { S.aiState = 'off'; return; }
    const ok = (x) => !S.ai[x.sig] && (S.fail[x.sig] || 0) < 2, st = S.model.stories;
    const s = st.slice(0, 6).find(x => x.newN > 0 && ok(x)) || st.find(ok);
    if (!s) { S.aiState = Object.keys(S.ai).length ? 'ok' : 'off'; return; }
    S.busy = true; S.aiState = 'busy';
    callAI(promptOf(s)).then(t => {
      const r = parse(t); if (!r) { S.fail[s.sig] = (S.fail[s.sig] || 0) + 1; return; }
      r._at = Date.now(); S.ai[s.sig] = r;
      const ks = Object.keys(S.ai).sort((a, b) => (S.ai[b]._at || 0) - (S.ai[a]._at || 0)); ks.slice(60).forEach(k => delete S.ai[k]);
      LSS(K.ai, S.ai);
    }).catch(() => { S.fail[s.sig] = (S.fail[s.sig] || 0) + 1; }).then(() => { S.busy = false; emit(); });
  }
  function emit() { if (!S.base) return; S.model = build(); S.subs.forEach(f => { try { f(S.model); } catch (e) {} }); setTimeout(queueAI, 0); }
  function start() { if (S.started || S.ext) return; S.started = true; const go = () => { if (!window.CarnetAccueil) return false; window.CarnetAccueil.sub(b => { S.base = b; emit(); }); return true; }; if (!go()) { const t = setInterval(() => { if (go()) clearInterval(t); }, 80); } }

  window.CarnetHistoires = {
    sub(f) { S.subs.add(f); if (S.model) f(S.model); start(); return () => S.subs.delete(f); },
    get() { return S.model; },
    base() { return S.base; },
    useBase(base, hooks) { S.ext = true; S.hooks = hooks || {}; S.base = base; emit(); },
    bg(a) { const h = S.hooks; return h && h.bg ? h.bg(a) : window.CarnetAccueil ? window.CarnetAccueil.bg(a) : 'var(--stripe-a)'; },
    logo(a) { const h = S.hooks; return h && h.logo ? h.logo(a) : window.CarnetAccueil ? window.CarnetAccueil.logo(a) : 'var(--h-line)'; },
    openA(a, e) { if (!a) return; const h = S.hooks; if (h && h.open) { if (e && e.preventDefault) e.preventDefault(); h.open(a.id); } else if (window.CarnetAccueil) window.CarnetAccueil.markRead(a.id); },
    setOpts(o) { let ch = false; if (o.ext) S.ext = true; if (o.mode && o.mode !== S.mode) { S.mode = o.mode; ch = true; } if (typeof o.ai === 'boolean' && o.ai !== S.aiOn) { S.aiOn = o.ai; ch = true; } if (ch) emit(); },
    markKnown(key) { const s = S.model && S.model.stories.find(x => x.key === key); if (!s) return; const t = Date.now(); s.nw.forEach(a => { S.known[a.id] = t; }); LSS(K.known, S.known); emit(); },
    markAll() { if (!S.model) return; const t = Date.now(); S.model.stories.forEach(s => s.nw.forEach(a => { S.known[a.id] = t; })); LSS(K.known, S.known); emit(); },
    unknow(ids) { (ids || []).forEach(id => { delete S.known[id]; }); LSS(K.known, S.known); emit(); },
    markRead(id) { if (!S.ext && window.CarnetAccueil) window.CarnetAccueil.markRead(id); },
    view(ids) { const v = visitNow(); if (!v) return; let ch = false; ids.forEach(id => { const xs = S.views[id] || []; if (!xs.includes(v)) { S.views[id] = xs.concat(v).slice(-3); ch = true; } }); if (ch) { LSS(K.views, S.views); if (S.mode === 'real') emit(); } },
    ask(key, q) { const s = S.model && S.model.stories.find(x => x.key === key); q = String(q || '').trim(); if (!s || !q) return; S.qs.push({ id: 'q' + Date.now().toString(36), key, tk: s.ktk.slice(0, 6), q: /[?？]$/.test(q) ? q : q + ' ?', at: Date.now() }); LSS(K.qs, S.qs); emit(); },
    removeQ(id) { S.qs = S.qs.filter(q => q.id !== id); LSS(K.qs, S.qs); emit(); },
    reset() { S.known = {}; S.views = {}; S.qs = []; LSS(K.known, {}); LSS(K.views, {}); LSS(K.qs, []); emit(); },
    when, unlabel
  };
})();
