import { useEffect, useLayoutEffect, useRef } from "react";
import { Icon } from "../Icons";
import type { Word } from "../types";
import { Lookup, type LookupActions } from "./Lookup";

/** A Lookup floating at the Word, for screens without a column to put it in. */
export function Popup({ word, anchor, onClose, ...actions }: LookupActions & { word: Word; anchor: HTMLElement; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const inside = useRef<HTMLElement>(null);

  // Above the word if it fits, else below; kept inside the window, also when its content grows.
  useLayoutEffect(() => {
    const el = box.current!;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const { clientWidth, clientHeight } = document.documentElement;
      const left = Math.max(12, Math.min(clientWidth - el.offsetWidth - 12, r.left + r.width / 2 - el.offsetWidth / 2));
      let top = r.top - el.offsetHeight - 10;
      if (top < 12) top = Math.max(12, Math.min(r.bottom + 10, clientHeight - el.offsetHeight - 12));
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    place();
    const grown = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    grown?.observe(el);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      grown?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);

  useEffect(() => {
    inside.current?.focus();
    return () => anchor.focus();
  }, [anchor]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    const click = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", click);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", click);
    };
  }, [anchor, onClose]);

  return (
    <div className="popup" ref={box}>
      <button className="icon-btn sm popup-close" type="button" aria-label="Đóng" onClick={onClose}>
        <Icon name="close" />
      </button>
      <Lookup key={`${word.lemma}|${word.surface}`} word={word} focusOn={inside} {...actions} />
    </div>
  );
}
