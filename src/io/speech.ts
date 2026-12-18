/** Synthèse vocale de l'iPhone (Web Speech). Sur iOS, elle doit être « débloquée » par un appui. */

function synth(): SpeechSynthesis | null {
  return typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
}

export function isSpeechAvailable(): boolean {
  return !!synth();
}

let voice: SpeechSynthesisVoice | null = null;
function frenchVoice(): SpeechSynthesisVoice | null {
  const s = synth();
  if (!s) return null;
  if (voice) return voice;
  const voices = s.getVoices();
  voice = voices.find((v) => v.lang === 'fr-FR' && v.localService) ?? voices.find((v) => v.lang?.startsWith('fr')) ?? null;
  return voice;
}

/** À appeler lors d'un appui de l'utilisateur (Commencer, Tester la voix) : autorise la voix ensuite. */
export function unlockSpeech(): void {
  const s = synth();
  if (!s) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    s.speak(u);
  } catch { /* la voix n'est pas indispensable */ }
}

export function speak(text: string): void {
  const s = synth();
  if (!s || !text) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'fr-FR';
    const v = frenchVoice();
    if (v) u.voice = v;
    u.rate = 1.05;
    s.speak(u);
  } catch { /* la voix n'est pas indispensable */ }
}

export function stopSpeech(): void {
  try { synth()?.cancel(); } catch { /* rien */ }
}
