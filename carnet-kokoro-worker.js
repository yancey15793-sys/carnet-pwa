/* Carnet — calcul de la voix Kokoro (worker de type module, hors du fil de l'interface).

   Messages reçus :  { type: 'init' }                    charge le modèle (≈ 88 Mo la première fois, puis cache)
                     { type: 'synth', key, text }        calcule un morceau de texte (une ou deux phrases)
   Messages envoyés : { type: 'progress', loaded, total } { type: 'ready' } { type: 'error', key?, message }
                     { type: 'done', key, blob, dur }    blob = WAV 16 bits mono 24 kHz

   kokoro-js ne propose que des voix anglaises et un phonétiseur anglais : la phonétique française vient
   d'espeak-ng (le phonétiseur de Piper) et le modèle est appelé avec la voix ff_siwis du dépôt officiel.
   Sur processeur (WASM, un seul fil) : environ 0,5× la vitesse de lecture sur iPhone, d'où la préparation
   à l'avance. WebGPU a été essayé : bloqué sur l'iPhone de l'utilisateur. */
const KOKORO_JS = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';
const KOKORO_REPO = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const PIPER_CHUNK = 'https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.5/dist/piper-o91UDS6e.js';
const PIPER_WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const PIPER_CFG = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json';
const VOICE = 'ff_siwis';

let tts = null, loading = null, piperPhon = null, phonMod = null, phonCb = null, idToPhon = null;
const post = (m, tr) => self.postMessage(m, tr || []);

/* ---------- Phonétique française (espeak-ng) ---------- */
async function getPhonMod() {
  if (!piperPhon) piperPhon = (await import(PIPER_CHUNK)).createPiperPhonemize;
  if (!phonMod) phonMod = await piperPhon({
    print: (d) => { const f = phonCb; phonCb = null; if (f) f(d); },
    printErr: () => {},
    locateFile: (u) => u.endsWith('.wasm') ? PIPER_WASM + '.wasm' : u.endsWith('.data') ? PIPER_WASM + '.data' : u
  });
  return phonMod;
}
function phonCall(m, text) {
  return new Promise((res, rej) => {
    const tm = setTimeout(() => { if (phonCb) { phonCb = null; rej(new Error('espeak sans réponse')); } }, 10000);
    phonCb = (d) => { clearTimeout(tm); try { res(JSON.parse(d)); } catch (e) { rej(e); } };
    try { m.callMain(['-l', 'fr', '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']); }
    catch (e) { clearTimeout(tm); phonCb = null; rej(e); }
  });
}
async function frPhonemes(text) {
  if (!idToPhon) { // secours : si espeak ne renvoie que des numéros, la table d'une voix Piper française les retraduit
    const cfg = await (await fetch(PIPER_CFG)).json();
    idToPhon = {}; for (const [ph, ids] of Object.entries(cfg.phoneme_id_map || {})) idToPhon[ids[0]] = ph;
  }
  let out;
  try { out = await phonCall(await getPhonMod(), text); }
  catch (e) { phonMod = null; out = await phonCall(await getPhonMod(), text); } // module neuf s'il refuse un second appel
  let ph;
  if (Array.isArray(out.phonemes)) ph = out.phonemes.flat(Infinity).join('');
  else if (typeof out.phonemes === 'string') ph = out.phonemes;
  else ph = (out.phoneme_ids || []).map(i => idToPhon[i] ?? '').filter(c => c !== '_' && c !== '^' && c !== '$').join('');
  // Mêmes retouches que kokoro-js applique à la sortie d'espeak-ng, plus les traits d'union d'espeak.
  return ph.replace(/-/g, '').replace(/([.!?])(?=\S)/g, '$1 ').replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').trim();
}

/* ---------- WAV ---------- */
function wav(samples, rate) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0, p = 44; i < n; i++, p += 2) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}

/* ---------- Modèle ---------- */
function init() {
  if (!loading) loading = (async () => {
    const { KokoroTTS } = await import(KOKORO_JS);
    const seen = {};
    tts = await KokoroTTS.from_pretrained(KOKORO_REPO, {
      dtype: 'q8', device: 'wasm',
      progress_callback: (p) => {
        if (p.status !== 'progress' || !p.total) return;
        seen[p.file] = p; let l = 0, t = 0; for (const x of Object.values(seen)) { l += x.loaded; t += x.total; }
        post({ type: 'progress', loaded: l, total: t });
      }
    });
    await getPhonMod();
    post({ type: 'ready' });
  })().catch((e) => { loading = null; post({ type: 'error', message: (e && e.message) || String(e) }); throw e; });
  return loading;
}

async function synth(key, text) {
  await init();
  const ph = await frPhonemes(text);
  const rate = 24000, pad = Math.round(rate * 0.12); // courte respiration en fin de morceau
  let pcm = new Float32Array(0);
  if (ph) {
    const { input_ids } = tts.tokenizer(ph, { truncation: true });
    const audio = await tts.generate_from_ids(input_ids, { voice: VOICE, speed: 1 });
    pcm = audio.audio;
  }
  const out = new Float32Array(pcm.length + pad); out.set(pcm);
  post({ type: 'done', key, blob: wav(out, rate), dur: out.length / rate });
}

// Un calcul à la fois : le gestionnaire n'envoie le suivant qu'après « done » ou « error ».
self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (m.type === 'init') await init();
    else if (m.type === 'synth') await synth(m.key, m.text);
  } catch (err) {
    if (m.type === 'synth') post({ type: 'error', key: m.key, message: (err && err.message) || String(err) });
  }
};
