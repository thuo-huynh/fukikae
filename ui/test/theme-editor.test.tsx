import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { fails, openApp } from "./app";
import { home, item } from "./fixtures";

const onPage = (name: string) => document.documentElement.style.getPropertyValue(name);
const SAKURA = { id: "own-1", name: "Sakura đêm", kind: "dark", bg: "#0F0A0D", surface: "#1E161B", ink: "#F8ECF1", accent: "#FF9EC4", glow1: "#C43E78", glow2: "#3B4FA8" };
const mine = (more: [string, string][] = []) => ({ settings: [["own_themes", JSON.stringify([SAKURA])], ...more] });
const pick = (name: string, value: string) => fireEvent.input(screen.getByLabelText(name), { target: { value } });
const saved = (calls: (c: string) => any[]) => JSON.parse(calls("set_setting").find((c) => c.key === "own_themes")!.value);

test("tạo theme từ theme đang dùng: xem trước ngay, lưu rồi dùng luôn", async () => {
  const { user, calls } = await openApp("#/settings/look");
  await user.click(screen.getByRole("link", { name: "Tạo theme" }));
  const name = await screen.findByLabelText("Tên theme");
  expect((name as HTMLInputElement).value).toBe("Đêm của tôi");
  await user.clear(name);
  await user.type(name, "Biển đêm");
  pick("Nền", "#001122");
  expect(onPage("--bg")).toBe("#001122");
  expect(calls("set_setting")).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Lưu theme" }));
  const tile = await screen.findByRole("button", { name: "Biển đêm, tối" });
  expect(tile.getAttribute("aria-pressed")).toBe("true");
  expect(onPage("--bg")).toBe("#001122");
  const [theme] = saved(calls);
  expect(theme).toMatchObject({ name: "Biển đêm", kind: "dark", bg: "#001122", ink: "#F4F0EE" });
  expect(calls("set_setting")).toContainEqual({ key: "theme_night", value: theme.id });
});

test("huỷ thì app về như cũ và không lưu gì", async () => {
  const { user, calls } = await openApp("#/theme/new");
  pick("Nền", "#550000");
  expect(onPage("--bg")).toBe("#550000");
  await user.click(screen.getByRole("link", { name: "Huỷ" }));
  await screen.findByRole("tab", { name: "Giao diện" });
  expect(onPage("--bg")).toBe("#0B0A0E");
  expect(calls("set_setting")).toEqual([]);
  expect(localStorage.getItem("fukikae:first-paint")).toContain("#0B0A0E");
});

test("cặp màu khó đọc được báo kèm con số, vẫn lưu được", async () => {
  await openApp("#/theme/new");
  pick("Nền", "#ffffff");
  pick("Chữ", "#888888");
  const row = within(screen.getByRole("list", { name: "Độ dễ đọc" })).getByText("Chữ trên nền").closest("li")!;
  expect(row.textContent).toContain("3,5:1");
  expect(row.textContent).toContain("khó đọc");
  expect((screen.getByRole("button", { name: "Lưu theme" }) as HTMLButtonElement).disabled).toBe(false);
});

test("đổi loại thì nền và chữ đổi theo loại đó", async () => {
  const { user } = await openApp("#/theme/new");
  await user.click(within(screen.getByRole("radiogroup", { name: "Loại" })).getByRole("radio", { name: "Sáng" }));
  expect(onPage("color-scheme")).toBe("light");
  expect(onPage("--bg")).toBe("#F1F2F7");
});

test("lấy màu từ ảnh của một video", async () => {
  const { user } = await openApp("#/theme/new", { home: () => home({ library: [item({ cover: "C:\\covers\\1.jpg" })] }), cover_color: "#6CC8FF" });
  await user.click(screen.getByRole("button", { name: "Lấy màu từ 京都の古いお寺" }));
  await waitFor(() => expect(onPage("--accent")).toBe("#6CC8FF"));
});

test("sửa theme của mình, giữ nguyên chỗ và tên", async () => {
  const { user, calls } = await openApp("#/settings/look", mine([["theme_night", "own-1"]]));
  expect(onPage("--bg")).toBe("#0F0A0D");
  await user.click(screen.getByRole("link", { name: "Sửa theme Sakura đêm" }));
  await screen.findByRole("heading", { name: "Sửa theme" });
  pick("Màu nhấn", "#ffd84d");
  await user.click(screen.getByRole("button", { name: "Lưu theme" }));
  await waitFor(() => expect(saved(calls)).toEqual([{ ...SAKURA, accent: "#FFD84D" }]));
});

test("xoá theme đang dùng thì về theme mặc định cùng loại", async () => {
  const { user, calls } = await openApp("#/theme/own-1", mine([["theme_night", "own-1"]]));
  await user.click(screen.getByRole("button", { name: "Xoá" }));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Xoá" }));
  await waitFor(() => expect(onPage("--bg")).toBe("#0B0A0E"));
  expect(calls("set_setting")).toEqual([{ key: "theme_night", value: "night" }, { key: "own_themes", value: "[]" }]);
});

test("theme mới trùng tên thì được thêm số", async () => {
  const { user, calls } = await openApp("#/theme/new", mine());
  const name = await screen.findByLabelText("Tên theme");
  await user.clear(name);
  await user.type(name, "Sakura đêm");
  await user.click(screen.getByRole("button", { name: "Lưu theme" }));
  await waitFor(() => expect(saved(calls).map((t: { name: string }) => t.name)).toEqual(["Sakura đêm", "Sakura đêm 2"]));
});

test("xuất và nhập đi qua hộp thoại của Windows và Rust", async () => {
  const one = await openApp("#/theme/own-1", { ...mine(), "plugin:dialog|save": "D:\\sakura.json" });
  await one.user.click(screen.getByRole("button", { name: "Xuất ra file" }));
  expect(await screen.findByText("Đã xuất theme")).toBeTruthy();
  expect(one.calls("export_theme")).toEqual([{ id: "own-1", to: "D:\\sakura.json" }]);
  one.unmount();

  let settings: unknown = [];
  const two = await openApp("#/settings/look", {
    settings: () => settings,
    "plugin:dialog|open": "D:\\sakura.json",
    import_theme: () => {
      settings = mine().settings;
      return "own-1";
    },
  });
  await two.user.click(screen.getByRole("button", { name: "Nhập từ file" }));
  expect(await screen.findByRole("button", { name: "Sakura đêm, tối" })).toBeTruthy();
  expect(two.calls("import_theme")).toEqual([{ from: "D:\\sakura.json" }]);
});

test("file theme hỏng thì nói lý do và không đổi gì", async () => {
  const { user } = await openApp("#/settings/look", { "plugin:dialog|open": "D:\\x.json", import_theme: fails("Không nhập được theme: thiếu màu nhấn.") });
  await user.click(screen.getByRole("button", { name: "Nhập từ file" }));
  expect(await screen.findByText("Không nhập được theme: thiếu màu nhấn.")).toBeTruthy();
  expect(onPage("--bg")).toBe("#0B0A0E");
});
