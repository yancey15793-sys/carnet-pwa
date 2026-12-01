/* Carnet — relais rapide Piper (worker de type module).

   Quand un morceau n'a pas encore été préparé par Kokoro, il est lu aussitôt avec Piper, environ dix fois plus
   rapide. La voix Piper fr_FR-siwis-medium vient du même enregistrement d'origine (Siwis) que la voix Kokoro
   ff_siwis : le passage de l'une à l'autre reste discret.

   Messages reçus :  { type: 'init' }  { type: 'synth', key, text, speed }
   Messages envoyés : { type: 'progress', loaded, total } { type: 'ready' } { type: 'error', key?, message }
                     { type: 'done', key, blob, dur }
   Modèle (≈ 60 Mo) gardé dans le cache `carnet-piper` ; ONNX Runtime 1.18 (version de ces modèles) depuis jsDelivr. */
import { frIds, warm, wav } from './carnet-espeak.js';

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/esm/ort.wasm.min.js';
const ORT_WASM = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const MODEL = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx';
const CACHE = 'carnet-piper';

let ort = null, session = null, cfg = null, loading = null;
const post = (m) => self.postMessage(m);

async function fetchCached(url, onProg) {
  let c = null; try { c = await caches.open(CACHE); const hit = await c.match(url); if (hit) return await hit.arrayBuffer(); } catch (e) {}
  const res = await fetch(url); if (!res.ok) throw new Error('Téléchargement refusé (' + res.status + ')');
  const total = +res.headers.get('content-length') || 0;
  let buf;
  if (res.body && total && onProg) {
    const rd = res.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProg(got, total); }
    const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } buf = all.buffer;
  } else buf = await res.arrayBuffer();
  try { if (c) await c.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })); } catch (e) {}
  return buf;
}

function init() {
  if (!loading) loading = (async () => {
    cfg = JSON.parse(new TextDecoder().decode(await fetchCached(MODEL + '.json')));
    ort = await import(ORT);
    ort.env.wasm.wasmPaths = ORT_WASM;
    ort.env.wasm.numThreads = 1; // pas d'isolation cross-origin sur le site : un seul fil
    const model = await fetchCached(MODEL, (l, t) => post({ type: 'progress', loaded: l, total: t }));
    session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
    await warm();
    post({ type: 'ready' });
  })().catch((e) => { loading = null; post({ type: 'error', message: (e && e.message) || String(e) }); throw e; });
  return loading;
}

async function synth(key, text, speed) {
  await init();
  const ids = await frIds(text), rate = (cfg.audio && cfg.audio.sample_rate) || 22050, inf = cfg.inference || {};
  const pad = Math.round(rate * 0.12);
  let pcm = new Float32Array(0);
  if (ids.length) {
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, (x) => BigInt(x)), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      // length_scale divisé par la vitesse : la voix est calculée directement au bon débit
      scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / (speed || 1), inf.noise_w ?? 0.8]), [3])
    };
    if ((cfg.num_speakers || 1) > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
    const out = await session.run(feeds);
    pcm = out.output.data;
  }
  const all = new Float32Array(pcm.length + pad); all.set(pcm);
  post({ type: 'done', key, blob: wav(all, rate), dur: all.length / rate });
}

// Le gestionnaire peut envoyer plusieurs morceaux d'affilée (morceau en cours + suivant) : on les traite dans l'ordre.
let chain = Promise.resolve();
self.onmessage = (e) => {
  const m = e.data || {};
  chain = chain.then(async () => {
    try {
      if (m.type === 'init') await init();
      else if (m.type === 'synth') await synth(m.key, m.text, m.speed);
    } catch (err) {
      if (m.type === 'synth') post({ type: 'error', key: m.key, message: (err && err.message) || String(err) });
    }
  });
};
