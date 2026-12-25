// Line icons from the prototype sprite (stroke, 24 px grid).
export type IconName =
  | "chip"
  | "book"
  | "wave"
  | "translate"
  | "voice"
  | "eye"
  | "folder"
  | "key"
  | "info"
  | "link"
  | "mic"
  | "offline"
  | "check"
  | "edit"
  | "trash"
  | "yt"
  | "film"
  | "doc"
  | "text"
  | "bookmark"
  | "cards"
  | "shelf"
  | "home"
  | "video"
  | "review"
  | "gear"
  | "back"
  | "prev"
  | "next"
  | "replay"
  | "full"
  | "search"
  | "close"
  | "speaker"
  | "minus"
  | "plus"
  | "panel"
  | "arrow"
  | "play"
  | "pause"
  | "palette"
  | "mini"
  | "loop"
  | "focus"
  | "down"
  | "download"
  | "upload"
  | "warn";

export function IconSprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs dangerouslySetInnerHTML={{ __html: SPRITE }} />
    </svg>
  );
}

export function Icon({ name, className = "ico" }: { name: IconName; className?: string }) {
  return (
    <svg className={className} aria-hidden="true">
      <use href={`#i-${name}`} />
    </svg>
  );
}

const SPRITE = `
    <symbol id="i-chip" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2.5"/><path d="M9.5 2.5V6M14.5 2.5V6M9.5 18v3.5M14.5 18v3.5M2.5 9.5H6M2.5 14.5H6M18 9.5h3.5M18 14.5h3.5"/></symbol>
    <symbol id="i-book" viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/></symbol>
    <symbol id="i-wave" viewBox="0 0 24 24"><path d="M3 12h2M7 8v8M11 5v14M15 9v6M19 7v10M21 12h0"/></symbol>
    <symbol id="i-translate" viewBox="0 0 24 24"><path d="M3.5 5.5h9M8 3.5v2M5.5 5.5c.8 3.4 3.3 5.9 6 7M10.5 5.5c-.8 3.6-3.4 6.4-7 8"/><path d="m12.5 20.5 4-9 4 9M14 17.5h5"/></symbol>
    <symbol id="i-voice" viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></symbol>
    <symbol id="i-eye" viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></symbol>
    <symbol id="i-folder" viewBox="0 0 24 24"><path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/></symbol>
    <symbol id="i-key" viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h1M10.5 10h1M14.5 10h1M8 14h8"/></symbol>
    <symbol id="i-info" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.5"/></symbol>
    <symbol id="i-link" viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></symbol>
    <symbol id="i-mic" viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></symbol>
    <symbol id="i-offline" viewBox="0 0 24 24"><path d="M2.5 8.5a14 14 0 0 1 6-3M21.5 8.5a14 14 0 0 0-8.3-3.4M5.5 12a9.5 9.5 0 0 1 3.5-2M18.5 12a9.5 9.5 0 0 0-2.4-1.6M9 15.5a4.5 4.5 0 0 1 6 0M12 19h0M3.5 3.5l17 17"/></symbol>
    <symbol id="i-check" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></symbol>
    <symbol id="i-edit" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/></symbol>
    <symbol id="i-trash" viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.5 11v5M13.5 11v5"/></symbol>
    <symbol id="i-yt" viewBox="0 0 24 24"><rect x="3" y="5.5" width="18" height="13" rx="4"/><path d="m10.5 9.5 4 2.5-4 2.5z"/></symbol>
    <symbol id="i-film" viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M3 9h18M8 4.5V9M13 4.5V9M7 13.5h6M7 16h10"/></symbol>
    <symbol id="i-doc" viewBox="0 0 24 24"><path d="M6.5 3h7.5l4.5 4.5v12A1.5 1.5 0 0 1 17 21H6.5A1.5 1.5 0 0 1 5 19.5v-15A1.5 1.5 0 0 1 6.5 3z"/><path d="M13.5 3v5h5M8.5 12.5h7M8.5 16h5"/></symbol>
    <symbol id="i-text" viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M12 9v7"/></symbol>
    <symbol id="i-bookmark" viewBox="0 0 24 24"><path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z"/><path d="M9.5 8.5h5"/></symbol>
    <symbol id="i-cards" viewBox="0 0 24 24"><rect x="6.5" y="6" width="13" height="14" rx="2.5"/><path d="M4.5 16V5.5A1.5 1.5 0 0 1 6 4h9.5"/><path d="M10 13h6"/></symbol>
    <symbol id="i-shelf" viewBox="0 0 24 24"><path d="M4 20h16M6 20V6h3v14M10.5 20V4h3v16M15 20l2.2-13 2.9.5L18 20"/></symbol>
    <symbol id="i-home" viewBox="0 0 24 24"><path d="M3.5 10.5 12 4l8.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z"/></symbol>
    <symbol id="i-video" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="m10 9.2 5 2.8-5 2.8z"/></symbol>
    <symbol id="i-review" viewBox="0 0 24 24"><rect x="3" y="6.5" width="13" height="14" rx="2"/><path d="M7 3.5h11.5A2.5 2.5 0 0 1 21 6v11.5"/></symbol>
    <symbol id="i-gear" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.5 4.5l1.6 1.6M17.9 17.9l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.5 19.5l1.6-1.6M17.9 6.1l1.6-1.6"/></symbol>
    <symbol id="i-back" viewBox="0 0 24 24"><path d="m14.5 18-6-6 6-6"/></symbol>
    <symbol id="i-prev" viewBox="0 0 24 24"><path d="m15 18-6-6 6-6"/></symbol>
    <symbol id="i-next" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></symbol>
    <symbol id="i-replay" viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5"/><path d="M4 4v4.5h4.5"/></symbol>
    <symbol id="i-full" viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></symbol>
    <symbol id="i-search" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></symbol>
    <symbol id="i-close" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></symbol>
    <symbol id="i-speaker" viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M16 9a4 4 0 0 1 0 6"/></symbol>
    <symbol id="i-minus" viewBox="0 0 24 24"><path d="M6 12h12"/></symbol>
    <symbol id="i-plus" viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></symbol>
    <symbol id="i-panel" viewBox="0 0 24 24"><path d="M4.5 5.5H19.5V18.5H4.5ZM9.5 5.5V18.5"/></symbol>
    <symbol id="i-arrow" viewBox="0 0 24 24"><path d="M4.5 12H19M13.5 6.5L19 12L13.5 17.5"/></symbol>
    <symbol id="i-play" viewBox="0 0 24 24"><path d="M8 5.5V18.5L18.5 12Z"/></symbol>
    <symbol id="i-pause" viewBox="0 0 24 24"><path d="M8.5 5.5V18.5M15.5 5.5V18.5"/></symbol>
    <symbol id="i-palette" viewBox="0 0 24 24"><path d="M12 4A8 8 0 1 0 12 20C13.5 20 13.5 18.5 13 17.6C12.4 16.4 13.2 15 14.6 15H16.5A3.5 3.5 0 0 0 20 11.5C20 7.3 16.4 4 12 4M8 11H8.01M11 7.8H11.01M15 8.5H15.01"/></symbol>
    <symbol id="i-mini" viewBox="0 0 24 24"><path d="M4.5 5.5H19.5V18.5H4.5ZM12 12H17V16H12Z"/></symbol>
    <symbol id="i-loop" viewBox="0 0 24 24"><path d="M5 11V10A3.5 3.5 0 0 1 8.5 6.5H18M15 3.5L18 6.5L15 9.5M19 13V14A3.5 3.5 0 0 1 15.5 17.5H6M9 20.5L6 17.5L9 14.5"/></symbol>
    <symbol id="i-focus" viewBox="0 0 24 24"><path d="M4 9V5H8M16 5H20V9M20 15V19H16M8 19H4V15M8.5 12H15.5"/></symbol>
    <symbol id="i-down" viewBox="0 0 24 24"><path d="M6 9.5L12 15.5L18 9.5"/></symbol>
    <symbol id="i-download" viewBox="0 0 24 24"><path d="M12 4.5V15M7.5 11L12 15.5L16.5 11M5 19.5H19"/></symbol>
    <symbol id="i-upload" viewBox="0 0 24 24"><path d="M12 15.5V5M7.5 9L12 4.5L16.5 9M5 19.5H19"/></symbol>
    <symbol id="i-warn" viewBox="0 0 24 24"><path d="M12 5L20 19H4ZM12 10.5V14M12 16.6H12.01"/></symbol>
`;
