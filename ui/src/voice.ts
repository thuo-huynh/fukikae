// Offline voice (VOICEVOX) for Lines and words that have no original audio (spec 5.8a).
import { api, mediaUrl } from "./api";

let current: HTMLAudioElement | null = null;

/** Speaks Japanese text; resolves with the voice's credit line ("VOICEVOX:四国めたん"). */
export async function say(text: string): Promise<string> {
  const s = await api.speak(text);
  current?.pause();
  current = new Audio(mediaUrl(s.path));
  await current.play();
  return s.credit;
}
