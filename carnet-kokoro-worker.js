/* Carnet — calcul de la voix Kokoro (worker de type module, hors du fil de l'interface).

   Messages reçus :  { type: 'init' }                          charge le modèle (≈ 88 Mo la première fois, puis cache)
                     { type: 'synth', key, text, speed }        calcule un morceau de texte à la vitesse demandée
   Messages envoyés : { type: 'progress', loaded, total } { type: 'ready' } { type: 'error', key?, message }
                     { type: 'done', key, blob, dur }          blob = WAV 16 bits mono 24 kHz

   kokoro-js ne propose que des voix anglaises et un phonétiseur anglais : la phonétique française vient
   d'espeak-ng (carnet-espeak.js) et le modèle est appelé avec la voix ff_siwis du dépôt officiel.
   Sur processeur (WASM, un seul fil) : environ 0,5× la vitesse de lecture sur iPhone, d'où la préparation à
   l'avance et le relais Piper. WebGPU a été essayé : bloqué sur l'iPhone de l'utilisateur. */
import { frIpa, warm, wav } from './carnet-espeak.js';

const KOKORO_JS = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js';
const KOKORO_REPO = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const VOICE = 'ff_siwis';

let tts = null, loading = null;
const post = (m) => self.postMessage(m);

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
    await warm();
    post({ type: 'ready' });
  })().catch((e) => { loading = null; post({ type: 'error', message: (e && e.message) || String(e) }); throw e; });
  return loading;
}

async function synth(key, text, speed) {
  await init();
  const ph = await frIpa(text);
  const rate = 24000, pad = Math.round(rate * 0.12); // courte respiration en fin de morceau
  let pcm = new Float32Array(0);
  if (ph) {
    const { input_ids } = tts.tokenizer(ph, { truncation: true });
    // Calculer directement au débit voulu : moins d'audio à produire, donc moins d'attente, et une voix plus nette
    // qu'un enregistrement accéléré après coup.
    const audio = await tts.generate_from_ids(input_ids, { voice: VOICE, speed: speed || 1 });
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
    else if (m.type === 'synth') await synth(m.key, m.text, m.speed);
  } catch (err) {
    if (m.type === 'synth') post({ type: 'error', key: m.key, message: (err && err.message) || String(err) });
  }
};
