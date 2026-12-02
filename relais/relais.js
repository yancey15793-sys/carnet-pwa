/* Carnet · relais personnel des flux (Worker Cloudflare, offre gratuite).
   Carnet l'appelle ainsi : https://<ton-relais>.workers.dev/?url=<adresse du flux, encodée>
   - Ne répond qu'à Carnet (origine de l'app ou aperçu local) : ce n'est pas un relais ouvert à tout le monde.
   - Lit uniquement des adresses http(s) publiques (pas de réseau local), en GET.
   - Parle le protocole du Feed Resolver : renvoie le statut d'origine (x-carnet-status), l'adresse finale après redirections
     (x-carnet-final-url), ETag / Last-Modified, et transmet If-None-Match / If-Modified-Since (réponse 304 = flux inchangé).
   - S'identifie honnêtement (« Carnet, lecteur RSS personnel ») : aucune usurpation de navigateur ou de robot.
   Offre gratuite Cloudflare : 100 000 requêtes par jour, sans carte bancaire. Usage de Carnet : quelques centaines par jour. */

const ORIGINES = [
  'https://yancey15793-sys.github.io',
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];
const UA = 'Mozilla/5.0 (compatible; Carnet/1.0; lecteur RSS personnel; +https://yancey15793-sys.github.io/carnet-pwa/)';
const ACCEPT = 'application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.9, text/html;q=0.8, */*;q=0.5';
const DELAI = 20000;              // ms d'attente du site d'origine
const TAILLE_MAX = 8 * 1024 * 1024; // 8 Mo : au-delà, ce n'est pas un flux

const autorisee = (o) => !!o && ORIGINES.some((x) => (typeof x === 'string' ? x === o : x.test(o)));

function cors(origine) {
  return {
    'Access-Control-Allow-Origin': origine,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Accept, If-None-Match, If-Modified-Since, X-Carnet-UA-Profile',
    'Access-Control-Expose-Headers': 'x-carnet-status, x-carnet-final-url, x-carnet-redirects, x-carnet-error, etag, last-modified, retry-after, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function erreur(code, statut, origine, extra) {
  return new Response('Relais Carnet : ' + code, {
    status: statut,
    headers: { ...(origine ? cors(origine) : {}), 'Content-Type': 'text/plain; charset=utf-8', 'x-carnet-error': code, 'Cache-Control': 'no-store', ...(extra || {}) },
  });
}

// Refuse le réseau local et les adresses internes (protection SSRF)
function adressePublique(u) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan')) return false;
  if (/^(0|10|127)\.\d+\.\d+\.\d+$/.test(h)) return false;
  if (/^169\.254\.\d+\.\d+$/.test(h) || /^192\.168\.\d+\.\d+$/.test(h) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/.test(h)) return false;
  if (h.includes(':') && (h === '::1' || h === '::' || /^(fc|fd|fe8|fe9|fea|feb)/.test(h))) return false;
  return true;
}

export default {
  async fetch(req) {
    const origine = req.headers.get('Origin') || '';
    const ok = autorisee(origine);

    if (req.method === 'OPTIONS') {
      return ok ? new Response(null, { status: 204, headers: cors(origine) }) : erreur('origin', 403, null);
    }
    if (req.method !== 'GET') return erreur('method', 405, ok ? origine : null);
    if (!ok) return erreur('origin', 403, null);

    const brut = new URL(req.url).searchParams.get('url');
    if (!brut) return erreur('bad_url', 400, origine);
    let cible;
    try { cible = new URL(brut); } catch (e) { return erreur('bad_url', 400, origine); }
    if (!adressePublique(cible)) return erreur('ssrf', 403, origine);

    const entetes = { 'User-Agent': UA, Accept: req.headers.get('Accept') || ACCEPT, 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.6' };
    const inm = req.headers.get('If-None-Match'), ims = req.headers.get('If-Modified-Since');
    if (inm) entetes['If-None-Match'] = inm;
    if (ims) entetes['If-Modified-Since'] = ims;

    let r;
    try {
      r = await fetch(cible.href, { headers: entetes, redirect: 'follow', signal: AbortSignal.timeout(DELAI) });
    } catch (e) {
      const lent = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      return erreur(lent ? 'timeout' : 'network', 504, origine);
    }

    const taille = +(r.headers.get('content-length') || 0);
    if (taille > TAILLE_MAX) return erreur('too_large', 413, origine);

    const sortie = {
      ...cors(origine),
      'Content-Type': r.headers.get('content-type') || 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'x-carnet-status': String(r.status),
      'x-carnet-final-url': r.url || cible.href,
      'x-carnet-redirects': r.redirected ? '1' : '0',
    };
    for (const k of ['etag', 'last-modified', 'retry-after']) { const v = r.headers.get(k); if (v) sortie[k] = v; }

    // 304 : flux inchangé, pas de corps. Les autres statuts sont relayés tels quels (Carnet lit x-carnet-status).
    if (r.status === 304) return new Response(null, { status: 304, headers: sortie });
    return new Response(r.body, { status: r.status, headers: sortie });
  },
};
