import { act, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentLine, fails, openApp } from "./app";
import * as fixtures from "./fixtures";
import { video } from "./media";

const focused = () => screen.findByRole("region", { name: "Chế độ tập trung" });
const mini = () => screen.findByRole("region", { name: "Cửa sổ nhỏ" });

test("N vào chế độ tập trung, đi giữa các câu, Esc về màn học đúng câu; video không nạp lại", async () => {
  const { user } = await openApp("#/study/1/11");
  await currentLine();
  const before = video();
  await act(async () => void before.play());
  await user.keyboard("n");
  const big = within(await focused());
  expect(big.getByText("Hôm nay mình đã đi.")).toBeTruthy();
  expect(big.getByText("Dịch máy")).toBeTruthy();
  expect(screen.queryByRole("list", { name: "Các câu" })).toBeNull();
  expect(screen.queryByRole("tab", { name: "Shadowing" })).toBeNull();

  await user.keyboard("d");
  expect((await focused()).querySelector("[aria-current]")?.textContent).toContain("Có điều mới để khám phá.");
  await user.click(screen.getByRole("button", { name: "Câu sau" }));
  expect((await focused()).querySelector("[aria-current]")?.textContent).toContain("Khu vườn");
  await user.click(screen.getByRole("button", { name: "Nghe lại câu" }));
  expect(video().currentTime).toBe(13);
  await user.click(screen.getByRole("radio", { name: "Gốc" }));
  expect((await focused()).textContent).not.toContain("Khu vườn");
  expect(screen.getByRole("button", { name: "Furigana" }).getAttribute("aria-pressed")).toBe("true");
  await user.keyboard("f");
  expect(screen.getByRole("button", { name: "Furigana" }).getAttribute("aria-pressed")).toBe("false");

  await user.keyboard("{Escape}");
  expect((await currentLine()).textContent).toContain("Khu vườn rất yên tĩnh.");
  expect(video()).toBe(before);
  expect(before.paused).toBe(false);
});

test("nút trên màn học cũng vào và ra chế độ tập trung; văn bản chỉ còn chữ", async () => {
  const { user } = await openApp("#/study/1", { study: () => fixtures.study({ kind: "text", mediaPath: "", durationMs: null }) });
  await currentLine();
  await user.click(screen.getByRole("button", { name: "Chế độ tập trung" }));
  expect((await focused()).textContent).toContain("Hôm nay mình đã đi.");
  expect(screen.queryByRole("button", { name: "Phát" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Thoát chế độ tập trung" }));
  await currentLine();
});

test("câu đang ẩn của Luyện nghe không lộ ra trong chế độ tập trung", async () => {
  const { user } = await openApp("#/study/1/11");
  await user.click(await screen.findByRole("tab", { name: "Luyện nghe" }));
  await user.click(screen.getByRole("button", { name: "Chế độ tập trung" }));
  expect((await focused()).textContent).not.toContain("Hôm nay");
});

test("Ctrl+M thu cửa sổ lại, video chạy tiếp, mở lại thì trả cửa sổ về", async () => {
  const { user, calls } = await openApp("#/study/1/11");
  await currentLine();
  const before = video();
  await act(async () => void before.play());
  await user.keyboard("{Control>}m{/Control}");
  expect((await mini()).textContent).toContain("Hôm nay mình đã đi.");
  expect(calls("mini_window")).toEqual([{ style: "wide" }]);
  expect(video()).toBe(before);
  expect(before.paused).toBe(false);

  await user.click(screen.getByRole("button", { name: "Dừng" }));
  expect(before.paused).toBe(true);
  await user.click(screen.getByRole("button", { name: "Câu sau" }));
  expect((await mini()).textContent).toContain("Có điều mới để khám phá.");

  await user.click(screen.getByRole("button", { name: "Mở cửa sổ lớn" }));
  expect((await currentLine()).textContent).toContain("Có điều mới để khám phá.");
  expect(calls("full_window")).toHaveLength(1);
  expect(video()).toBe(before);
});

test("đổi kiểu cửa sổ nhỏ và nhớ kiểu dùng lần trước", async () => {
  const { user, calls } = await openApp("#/study/1", { settings: [["mini_style", "strip"]] });
  await currentLine();
  await user.click(screen.getByRole("button", { name: "Cửa sổ nhỏ" }));
  await mini();
  await user.click(screen.getByRole("button", { name: /^Đổi kiểu/ }));
  await waitFor(() => expect(calls("mini_window")).toEqual([{ style: "strip" }, { style: "square" }]));
  expect(calls("set_setting")).toEqual([{ key: "mini_style", value: "square" }]);
});

test("Source YouTube không có kiểu dải ngang", async () => {
  const { user, calls } = await openApp("#/study/1", { study: () => fixtures.study({ kind: "youtube", mediaPath: "M7lc1UVf-VE" }), settings: [["mini_style", "strip"]] });
  await currentLine();
  await user.keyboard("{Control>}m{/Control}");
  await mini();
  await user.click(screen.getByRole("button", { name: /^Đổi kiểu/ }));
  await user.click(screen.getByRole("button", { name: /^Đổi kiểu/ }));
  await waitFor(() => expect(calls("mini_window")).toEqual([{ style: "wide" }, { style: "square" }, { style: "wide" }]));
});

test("Windows không thu cửa sổ được thì nói ra và giữ màn học", async () => {
  const { user } = await openApp("#/study/1", { mini_window: fails("Không đổi được cửa sổ.") });
  await currentLine();
  await user.keyboard("{Control>}m{/Control}");
  expect(await screen.findByText("Không đổi được cửa sổ.")).toBeTruthy();
  await currentLine();
});

test("ngoài màn học Ctrl+M không làm gì; rời bài khi đang thu nhỏ thì trả cửa sổ về", async () => {
  const { user, calls, goTo } = await openApp("#/home");
  await user.keyboard("{Control>}m{/Control}");
  expect(calls("mini_window")).toEqual([]);
  await goTo("#/study/1");
  await currentLine();
  await user.keyboard("{Control>}m{/Control}");
  await mini();
  await goTo("#/review");
  await waitFor(() => expect(calls("full_window")).toHaveLength(1));
});
