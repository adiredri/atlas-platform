import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { IconButton } from '@/ui';

/** True when the browser can read text aloud. Nothing here is required: every item also shows the text. */
export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

export function speak(text: string, lang = 'en-US', rate = 0.9): void {
  if (!canSpeak()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = rate;
  window.speechSynthesis.speak(u);
}

/** A small "listen" button. It renders nothing in a browser without speech synthesis. */
export function SpeakButton({ text, label }: { text: string; label?: string }) {
  const [ok] = useState(canSpeak);
  if (!ok) return null;
  return (
    <IconButton label={label ?? `השמעה: ${text}`} onClick={() => speak(text)}>
      <Volume2 />
    </IconButton>
  );
}
