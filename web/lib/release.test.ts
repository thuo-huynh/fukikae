import { afterEach, expect, test, vi } from "vitest";
import { latestRelease, readRelease } from "./release";

const asset = (name: string, size: number) => ({ name, size, browser_download_url: `https://example.test/${name}` });
const release = {
  tag_name: "v0.10.0",
  assets: [asset("Torii_0.10.0_x64-portable.zip", 20_508_888), asset("Torii_0.10.0_x64-setup.exe", 17_981_260), asset("Torii_0.10.0_x64_en-US.msi", 20_496_384)],
};
afterEach(() => vi.unstubAllGlobals());

test("finds the three files of a release", () => {
  expect(readRelease(release)).toEqual({
    version: "0.10.0",
    setup: { url: "https://example.test/Torii_0.10.0_x64-setup.exe", megabytes: 18 },
    msi: { url: "https://example.test/Torii_0.10.0_x64_en-US.msi", megabytes: 20 },
    portable: { url: "https://example.test/Torii_0.10.0_x64-portable.zip", megabytes: 21 },
  });
});

test("a release without setup.exe is not offered", () => {
  expect(readRelease({ ...release, assets: release.assets.slice(0, 1) })).toBeNull();
});

test("GitHub refusing or not answering gives nothing instead of an error", async () => {
  vi.stubGlobal("fetch", async () => new Response("rate limited", { status: 403 }));
  expect(await latestRelease()).toBeNull();
  vi.stubGlobal("fetch", async () => Promise.reject(new Error("offline")));
  expect(await latestRelease()).toBeNull();
});
