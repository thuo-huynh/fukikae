// The rules of the Feedback board, run against the real migration in an in-process Postgres.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";

const OWNER = "00000000-0000-4000-8000-000000000001";
const LAN = "00000000-0000-4000-8000-000000000002";
const MINH = "00000000-0000-4000-8000-000000000003";
const NAMES: Record<string, string> = { [OWNER]: "Thương", [LAN]: "Lan", [MINH]: "Minh" };
let prepared: PGlite;
let db: PGlite;

/** What Supabase has before our migration: roles, sign-in and an open default for new tables. */
const SUPABASE = `
  create role anon; create role authenticated;
  create schema extensions; grant usage on schema extensions, public to anon, authenticated;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.user', true), '')::uuid $$;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`;

/** Runs one statement as a Visitor (null) or as someone signed in, the way the site's requests arrive. */
async function as<T = Record<string, unknown>>(who: string | null, sql: string, values: unknown[] = []): Promise<T[]> {
  return db.transaction(async (t) => {
    await t.query("select set_config('test.user', $1, true)", [who ?? ""]);
    await t.exec(`set local role ${who ? "authenticated" : "anon"}`);
    return (await t.query<T>(sql, values)).rows;
  });
}
const post = async (who: string, title = "Thêm chế độ đọc dọc", name = NAMES[who] ?? "") => (await as<{ id: number }>(who, "select create_post($1, 'Nội dung', $2) as id", [title, name]))[0].id;
const comment = async (who: string, id: number, body = "Mình cũng cần", name = NAMES[who] ?? "") => (await as<{ id: number }>(who, "select add_comment($1, $2, $3) as id", [id, body, name]))[0].id;
const read = async (who: string | null, id: number) => (await as<{ title: string; votes: number; comments: number; answered: boolean; author: string | null }>(who, "select * from posts where id = $1", [id]))[0];
const titles = async (who: string | null, args: string) => (await as<{ title: string }>(who, `select title from list_posts(${args})`)).map((r) => r.title);

beforeAll(async () => {
  db = prepared = await PGlite.create({ extensions: { unaccent } });
  await db.exec(SUPABASE);
  await db.exec(readFileSync(new URL("./migrations/20261226000000_feedback_board.sql", import.meta.url), "utf8"));
  await db.exec(`insert into auth.users values ('${OWNER}'), ('${LAN}'), ('${MINH}')`);
  await db.exec(`insert into members (id, name, is_owner) values ('${OWNER}', 'Thương', true)`);
});
beforeEach(async () => {
  db = (await prepared.clone()) as PGlite;
});
afterEach(() => db.close());

test("a Visitor reads everything public and writes nothing", async () => {
  const id = await post(LAN);
  await comment(MINH, id);
  expect(await read(null, id)).toMatchObject({ title: "Thêm chế độ đọc dọc", votes: 1, comments: 1, answered: false });
  expect(await as(null, "select body from comments")).toHaveLength(1);
  await expect(as(null, "select create_post('Một bài mới', '')")).rejects.toThrow(/permission denied/);
  expect(await as(null, "select * from votes")).toEqual([]);
});

test("nobody writes to a table directly, and nobody sees who is blocked", async () => {
  const id = await post(LAN);
  for (const sql of ["update posts set votes = 99", "insert into votes values (1, auth.uid())", "delete from comments", "update members set is_owner = true", "select blocked_at from members", "select * from written", "select writer()", "select need_owner()"])
    await expect(as(LAN, sql), sql).rejects.toThrow(/permission denied/);
  expect((await read(null, id)).votes).toBe(1);
});

test("one Vote each, which can be taken back; others' Votes are not shown", async () => {
  const id = await post(LAN);
  await as(MINH, "select set_vote($1, true)", [id]);
  await as(MINH, "select set_vote($1, true)", [id]);
  expect((await read(null, id)).votes).toBe(2);
  expect(await as(MINH, "select member from votes")).toEqual([{ member: MINH }]);
  await as(MINH, "select set_vote($1, false)", [id]);
  expect((await read(null, id)).votes).toBe(1);
});

test("at most 5 Posts a day, also when some were deleted; the Owner has no limit", async () => {
  for (let i = 0; i < 5; i++) await post(LAN, `Góp ý số ${i}`);
  await as(LAN, "select delete_post(1)");
  await expect(post(LAN)).rejects.toThrow("too_many");
  await db.exec("update written set at = now() - interval '25 hours'");
  await post(LAN);
  for (let i = 0; i < 6; i++) await post(OWNER, `Bài của chủ ${i}`);
});

test("at most 30 Comments a day", async () => {
  const id = await post(LAN);
  for (let i = 0; i < 30; i++) await comment(MINH, id);
  await expect(comment(MINH, id)).rejects.toThrow("too_many");
});

test("only the author edits or deletes", async () => {
  const id = await post(LAN);
  const c = await comment(LAN, id);
  await expect(as(MINH, "select edit_post($1, 'Tiêu đề khác', '')", [id])).rejects.toThrow("not_found");
  await expect(as(MINH, "select delete_post($1)", [id])).rejects.toThrow("not_found");
  await expect(as(MINH, "select edit_comment($1, 'x')", [c])).rejects.toThrow("not_found");
  await expect(as(MINH, "select delete_comment($1)", [c])).rejects.toThrow("not_found");
  await as(LAN, "select edit_post($1, 'Tiêu đề khác', '')", [id]);
  expect((await read(null, id)).title).toBe("Tiêu đề khác");
});

test("deleting a Post others commented on keeps the Comments and drops its text and author", async () => {
  const id = await post(LAN);
  await comment(MINH, id);
  expect(await as(LAN, "select delete_post($1) as gone", [id])).toEqual([{ gone: false }]);
  expect(await read(null, id)).toMatchObject({ title: "Bài đã xoá", body: "", author: null, comments: 1 });
  expect(await titles(null, "")).toEqual([]);
  const alone = await post(LAN);
  expect(await as(LAN, "select delete_post($1) as gone", [alone])).toEqual([{ gone: true }]);
  expect(await read(null, alone)).toBeUndefined();
});

test("the Owner's tools are the Owner's only", async () => {
  const id = await post(LAN);
  const c = await comment(LAN, id);
  for (const sql of [`set_status(${id}, 'planned')`, `hide_post(${id}, true)`, `hide_comment(${c}, true)`, `block_member('${MINH}', true)`, "blocked_members()"])
    await expect(as(LAN, `select ${sql}`), sql).rejects.toThrow("not_owner");
});

test("Hidden things are seen by their author and the Owner, and not counted", async () => {
  const id = await post(LAN);
  const c = await comment(MINH, id);
  await as(OWNER, "select hide_comment($1, true)", [c]);
  expect(await read(null, id)).toMatchObject({ comments: 0 });
  expect(await as(LAN, "select id from comments")).toEqual([]);
  expect(await as(MINH, "select id from comments")).toHaveLength(1);
  await as(OWNER, "select hide_post($1, true)", [id]);
  expect(await read(null, id)).toBeUndefined();
  expect(await read(MINH, id)).toBeUndefined();
  expect(await as(MINH, "select id from comments where hidden_at is null")).toEqual([]);
  expect(await read(LAN, id)).toBeDefined();
  expect(await read(OWNER, id)).toBeDefined();
  await expect(comment(MINH, id)).rejects.toThrow("not_found");
});

test("blocking stops someone and hides all they wrote; unblocking lets them write again", async () => {
  const id = await post(LAN);
  const kept = await post(MINH, "Bài của Minh");
  await comment(LAN, kept);
  await as(OWNER, `select block_member('${LAN}', true)`);
  await expect(post(LAN)).rejects.toThrow("blocked");
  await expect(comment(LAN, kept)).rejects.toThrow("blocked");
  await expect(as(LAN, "select set_vote($1, false)", [id])).rejects.toThrow("blocked");
  expect(await titles(null, "")).toEqual(["Bài của Minh"]);
  expect(await read(null, kept)).toMatchObject({ comments: 0 });
  expect(await as(LAN, "select blocked from me()")).toEqual([{ blocked: true }]);
  expect(await as(OWNER, "select name from blocked_members()")).toEqual([{ name: "Lan" }]);
  await as(OWNER, `select block_member('${LAN}', false)`);
  await post(LAN, "Bài mới sau khi bỏ chặn");
});

test("a name is optional, can change with the next writing, and nobody takes the Owner's", async () => {
  const id = await post(LAN, "Bài không tên", "  ");
  const author = async () => (await as<{ author: string | null }>(null, "select author from list_posts() where id = $1", [id]))[0].author;
  expect(await author()).toBeNull();
  await comment(LAN, id, "Thêm một ý", "  Hoa   Mai ");
  expect(await author()).toBe("Hoa Mai");
  await expect(comment(LAN, id, "x", "THUONG")).rejects.toThrow("name_taken");
  await expect(comment(LAN, id, "x", "a".repeat(31))).rejects.toThrow("bad_name");
  await comment(OWNER, id, "Cảm ơn bạn", "Thương");
});

test("the list: everything by default, by Status, by Votes", async () => {
  const a = await post(LAN, "Xuất từ ra Anki");
  const b = await post(LAN, "Video bị đen hình");
  await as(MINH, "select set_vote($1, true)", [a]);
  await as(OWNER, "select set_status($1, 'done')", [a]);
  await expect(as(OWNER, "select set_status($1, 'declined')", [a])).rejects.toThrow("bad_status");
  await comment(OWNER, b, "Đã thấy lỗi, mình đang sửa");
  expect(await titles(null, "")).toEqual(["Video bị đen hình", "Xuất từ ra Anki"]);
  expect(await titles(null, "p_top => true")).toEqual(["Xuất từ ra Anki", "Video bị đen hình"]);
  expect(await titles(null, "p_status => 'done'")).toEqual(["Xuất từ ra Anki"]);
  expect((await read(null, b)).answered).toBe(true);
});

test("search works without accents, in every Status", async () => {
  const id = await post(LAN, "Đọc PDF chữ dọc");
  await as(OWNER, "select set_status($1, 'done')", [id]);
  expect(await titles(null, "'chu doc'")).toEqual(["Đọc PDF chữ dọc"]);
  expect(await titles(null, "'100%'")).toEqual([]);
});

test("a Post's page in one piece: author, Votes, Comments", async () => {
  const id = await post(MINH, "PDF chữ dọc");
  await comment(OWNER, id, "Cảm ơn bạn");
  const hidden = await comment(LAN, id, "quảng cáo");
  await as(OWNER, "select hide_comment($1, true)", [hidden]);
  const page = async (who: string | null) => (await as<{ p: Record<string, unknown> }>(who, "select read_post($1) as p", [id]))[0].p;
  expect(await page(null)).toMatchObject({
    title: "PDF chữ dọc", status: "new", voted: false, author: { name: "Minh", is_owner: false },
    comments: [{ body: "Cảm ơn bạn", author: { name: "Thương", is_owner: true } }],
  });
  expect(await page(MINH)).toMatchObject({ voted: true });
  expect(((await page(OWNER)).comments as unknown[]).length).toBe(2);
  expect((await as<{ p: unknown }>(null, "select read_post(999) as p"))[0].p).toBeNull();
});
