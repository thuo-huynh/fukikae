import { latestRelease, RELEASES } from "../lib/release";
import { CopyLink } from "./CopyLink";
import { Download } from "./Icons";

export async function DownloadButton() {
  const release = await latestRelease();
  return (
    <div className="get">
      <div className="get-pc">
        <a className="btn btn-primary lg" href={release?.setup.url ?? RELEASES}>
          <Download /> Tải cho Windows
        </a>
        <span className="small">{release ? `Bản ${release.version}, ${release.setup.megabytes} MB, miễn phí` : "Windows 10 và 11, miễn phí"}</span>
      </div>
      <div className="get-phone">
        <CopyLink />
      </div>
    </div>
  );
}
