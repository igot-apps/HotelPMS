import { useCallback, useEffect, useState } from 'react';

// Free read-aloud using the browser's own voices (no API, no cost). Picks the most natural English
// voice the device has: Edge "Natural"/"Online", Google, Apple "Enhanced"/"Premium" voices first.
const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

function bestVoice() {
  const voices = window.speechSynthesis.getVoices().filter((v) => /^en\b|^en-/i.test(v.lang));
  const score = (v) => (/natural/i.test(v.name) ? 50 : 0) + (/online|neural/i.test(v.name) ? 20 : 0) + (/google/i.test(v.name) ? 15 : 0)
    + (/enhanced|premium|siri/i.test(v.name) ? 15 : 0) + (/en-(GB|GH|NG|ZA)/i.test(v.lang) ? 3 : 0) + (/en-US/i.test(v.lang) ? 2 : 0) + (v.localService ? 0 : 1);
  return voices.sort((a, b) => score(b) - score(a))[0] || null;
}

// Answers are markdown; read words, not symbols. "GHS" is read as "cedis" so amounts sound natural.
export function speakableText(markdown) {
  return String(markdown || '')
    .replace(/`+/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[*_~>|]/g, '')
    .replace(/\bGHS\s?([\d,.]+)/g, '$1 cedis')
    .replace(/([\d,.]+)\s?GHS\b/g, '$1 cedis')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

// Chrome stops long utterances after ~15 seconds, so speak in sentence-sized pieces.
function chunks(text, max = 220) {
  const out = [];
  for (const sentence of text.match(/[^.!?]+[.!?]*/g) || [text]) {
    let s = sentence.trim();
    while (s.length > max) { const cut = s.lastIndexOf(' ', max) > 40 ? s.lastIndexOf(' ', max) : max; out.push(s.slice(0, cut)); s = s.slice(cut).trim(); }
    if (s) out.push(s);
  }
  return out;
}

export default function useReadAloud() {
  const [speakingId, setSpeakingId] = useState(null);

  useEffect(() => {
    if (!supported) return undefined;
    window.speechSynthesis.getVoices(); // starts loading voices in Chrome
    return () => window.speechSynthesis.cancel();
  }, []);

  const stop = useCallback(() => { if (supported) window.speechSynthesis.cancel(); setSpeakingId(null); }, []);

  const speak = useCallback((id, markdown) => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const parts = chunks(speakableText(markdown));
    if (!parts.length) return;
    const voice = bestVoice();
    setSpeakingId(id);
    parts.forEach((part, index) => {
      const utterance = new SpeechSynthesisUtterance(part);
      if (voice) { utterance.voice = voice; utterance.lang = voice.lang; }
      utterance.rate = 1;
      if (index === parts.length - 1) utterance.onend = () => setSpeakingId((current) => (current === id ? null : current));
      utterance.onerror = (event) => { if (event.error !== 'interrupted' && event.error !== 'canceled') setSpeakingId((current) => (current === id ? null : current)); };
      synth.speak(utterance);
    });
  }, []);

  return { supported, speakingId, speak, stop };
}
