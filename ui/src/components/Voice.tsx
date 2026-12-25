import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api, errorText, onEvent } from "../api";
import { say } from "../voice";
import { ModelOffer } from "./Jobs";

/**
 * The offline voice for one screen. `note` shows whose voice is speaking or, when the
 * voice Model is missing, offers to download it right there and then reads the text.
 */
export function useVoice(): { speak: (text: string) => void; credit: string | null; note: ReactNode } {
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
        const voice = (await api.models().catch(() => [])).find((m) => m.id === "voice");
        if (voice && voice.state !== "ready") {
          waiting.current = text;
          setMissing(true);
        } else setError(errorText(e));
      },
    );
  }, []);

  useEffect(
    () =>
      onEvent<{ id: string }>("model-done", async ({ id }) => {
        if (id !== "voice" || waiting.current == null) return;
        const voice = (await api.models().catch(() => [])).find((m) => m.id === "voice");
        if (voice?.state !== "ready" || waiting.current == null) return;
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
    <p className="muted small voice-credit">Giọng đọc {credit}</p>
  ) : null;
  return { speak, credit, note };
}
