import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { errorText, onEvent } from "../api";
import { say, voiceReady } from "../voice";
import { ModelOffer } from "./Jobs";

/**
 * The offline voice for one screen. `note` shows whose voice is speaking or, when the
 * voice Model is missing, offers to download it right there and then reads the text.
 */
export function useVoice(): { speak: (text: string) => void; speakIfReady: (text: string) => void; credit: string | null; note: ReactNode } {
  const [credit, setCredit] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const waiting = useRef<string | null>(null);

  const speak = useCallback((text: string) => {
    setError(null);
    say(text).then(
      (c) => {
        setCredit(c);
        setMissing(false);
      },
      async (e) => {
        if (await voiceReady()) return setError(errorText(e));
        waiting.current = text;
        setMissing(true);
      },
    );
  }, []);
  /** For speech nobody asked for just now: silent rather than offering a download. */
  const speakIfReady = useCallback(async (text: string) => void ((await voiceReady()) && speak(text)), [speak]);

  useEffect(
    () =>
      onEvent<{ id: string }>("model-done", async ({ id }) => {
        if (id !== "voice" || waiting.current == null) return;
        if (!(await voiceReady()) || waiting.current == null) return;
        const text = waiting.current;
        waiting.current = null;
        setMissing(false);
        speak(text);
      }),
    [speak],
  );
  useEffect(() => () => void (waiting.current = null), []);

  const note = missing ? (
    <ModelOffer id="voice" what="giọng đọc VOICEVOX" />
  ) : error ? (
    <p className="field-err small" role="alert">
      {error}
    </p>
  ) : credit ? (
    <p className="muted small">Giọng đọc {credit}</p>
  ) : null;
  return { speak, speakIfReady, credit, note };
}
