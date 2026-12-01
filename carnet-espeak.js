/* Carnet — phonétique française avec espeak-ng (module ES, importé par les workers Kokoro et Piper).

   espeak-ng vient du phonétiseur de Piper (piper_phonemize, compilé en WASM, ≈ 17 Mo de données de langue).
   - frIds(texte)  → numéros de phonèmes au format Piper (pour les voix Piper)
   - frIpa(texte)  → phonétique en alphabet phonétique international (pour Kokoro)
   Un seul module espeak est gardé ; s'il refuse un second appel, on en recrée un. */
const PIPER_CHUNK = 'https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.5/dist/piper-o91UDS6e.js';
const PIPER_WASM = 'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const PIPER_CFG = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json';

let factory = null, mod = null, cb = null, idToPhon = null;

async function getMod() {
  if (!factory) factory = (await import(PIPER_CHUNK)).createPiperPhonemize;
  if (!mod) mod = await factory({
    print: (d) => { const f = cb; cb = null; if (f) f(d); },
    printErr: () => {},
    locateFile: (u) => u.endsWith('.wasm') ? PIPER_WASM + '.wasm' : u.endsWith('.data') ? PIPER_WASM + '.data' : u
  });
  return mod;
}
function call(m, text) {
  return new Promise((res, rej) => {
    const tm = setTimeout(() => { if (cb) { cb = null; rej(new Error('espeak sans réponse')); } }, 10000);
    cb = (d) => { clearTimeout(tm); try { res(JSON.parse(d)); } catch (e) { rej(e); } };
    try { m.callMain(['-l', 'fr', '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']); }
    catch (e) { clearTimeout(tm); cb = null; rej(e); }
  });
}
// Les deux workers appellent espeak un texte à la fois : on enchaîne les appels pour ne jamais les mélanger.
let chain = Promise.resolve();
function run(text) {
  const p = chain.then(async () => {
    try { return await call(await getMod(), text); }
    catch (e) { mod = null; return await call(await getMod(), text); }
  });
  chain = p.catch(() => {});
  return p;
}

export async function warm() { await getMod(); }

export async function frIds(text) {
  const out = await run(String(text || '').trim());
  return out.phoneme_ids || [];
}

export async function frIpa(text) {
  const out = await run(String(text || '').trim());
  let ph;
  if (Array.isArray(out.phonemes)) ph = out.phonemes.flat(Infinity).join('');
  else if (typeof out.phonemes === 'string') ph = out.phonemes;
  else { // secours : la table d'une voix Piper française retraduit les numéros en phonèmes
    if (!idToPhon) {
      const cfg = await (await fetch(PIPER_CFG)).json();
      idToPhon = {}; for (const [p, ids] of Object.entries(cfg.phoneme_id_map || {})) idToPhon[ids[0]] = p;
    }
    ph = (out.phoneme_ids || []).map(i => idToPhon[i] ?? '').filter(c => c !== '_' && c !== '^' && c !== '$').join('');
  }
  // Mêmes retouches que kokoro-js applique à la sortie d'espeak-ng, plus les traits d'union d'espeak.
  return ph.replace(/-/g, '').replace(/([.!?])(?=\S)/g, '$1 ').replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').trim();
}

export function wav(samples, rate) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0, p = 44; i < n; i++, p += 2) { const s = Math.max(-1, Math.min(1, samples[i])); v.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: 'audio/wav' });
}
