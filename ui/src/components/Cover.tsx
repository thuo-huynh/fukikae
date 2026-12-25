import { useState } from "react";
import { mediaUrl } from "../api";
import { Icon } from "../Icons";
import { KIND } from "../library";
import type { LibraryItem } from "../types";

/** A Source's picture. A PDF or a text shows its own words; a video without a picture its kind. */
export function Cover({ item, className = "" }: { item: Pick<LibraryItem, "kind" | "title" | "cover">; className?: string }) {
  // The cache may have been cleaned since the library was read.
  const [gone, setGone] = useState<string | null>(null);
  const page = item.kind === "pdf" || item.kind === "text";
  return (
    <span className={`cover ${page ? "page-cover" : ""} ${className}`} aria-hidden="true">
      {item.cover && item.cover !== gone ? (
        <img src={mediaUrl(item.cover)} alt="" loading="lazy" onError={() => setGone(item.cover)} />
      ) : page ? (
        <span lang="ja">{item.title}</span>
      ) : (
        <Icon name={KIND[item.kind].icon} className="ico big" />
      )}
    </span>
  );
}
