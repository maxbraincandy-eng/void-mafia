/**
 * ერთი ღამე — the optional spoken narration ("მაფიოზებო, გაიღვიძეთ…"). The browser's own speechSynthesis, with a
 * Georgian voice if the device has one; if it has none (most do not) nothing is said, quietly — the same words are
 * on the screen for everybody anyway.
 */
let voice: SpeechSynthesisVoice | null | undefined;

function pick(): SpeechSynthesisVoice | null {
  try {
    const list = window.speechSynthesis.getVoices();
    return list.find(v => v.lang?.toLowerCase().startsWith('ka')) ?? null;
  } catch { return null; }
}

/** Whether this device can speak Georgian (voices may load a moment after the page does). */
export function canNarrate(): boolean {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    voice = pick();
    return !!voice;
  } catch { return false; }
}

export function narrate(text: string): void {
  try {
    if (!canNarrate() || !voice) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice; u.lang = voice.lang; u.rate = 0.92; u.pitch = 0.9;
    window.speechSynthesis.speak(u);
  } catch { /* narration is a nicety */ }
}

export function stopNarration(): void { try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } }
