import { pieces } from "../../lib/words";

/** What someone wrote: plain text with its line breaks, and links search engines do not follow. */
export const Text = ({ children }: { children: string }) => (
  <div className="written">
    {pieces(children).map((p, i) =>
      p.url ? (
        <a key={i} href={p.text} rel="nofollow ugc noopener noreferrer" target="_blank">
          {p.text}
        </a>
      ) : (
        p.text
      ),
    )}
  </div>
);
