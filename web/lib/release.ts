// The newest release of the app, as GitHub tells it.

export const REPOSITORY = "https://github.com/thuo-huynh/torii";
export const RELEASES = `${REPOSITORY}/releases/latest`;

export interface Release {
  version: string;
  setup: Asset;
  msi: Asset | null;
  portable: Asset | null;
}
export interface Asset {
  url: string;
  /** Whole megabytes, as shown beside the button. */
  megabytes: number;
}

interface GitHubRelease {
  tag_name: string;
  assets: { name: string; size: number; browser_download_url: string }[];
}

/** Null when the release has no setup.exe to offer. */
export function readRelease(r: GitHubRelease): Release | null {
  const asset = (end: string): Asset | null => {
    const a = r.assets.find((x) => x.name.endsWith(end));
    return a ? { url: a.browser_download_url, megabytes: Math.round(a.size / 1_000_000) } : null;
  };
  const setup = asset("-setup.exe");
  return setup && { version: r.tag_name.replace(/^v/, ""), setup, msi: asset(".msi"), portable: asset("-portable.zip") };
}

/** Asked at most once an hour. Null when GitHub does not answer: the button then opens the releases page. */
export async function latestRelease(): Promise<Release | null> {
  try {
    const answer = await fetch("https://api.github.com/repos/thuo-huynh/torii/releases/latest", {
      headers: { accept: "application/vnd.github+json" },
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000),
    });
    return answer.ok ? readRelease(await answer.json()) : null;
  } catch {
    return null;
  }
}
