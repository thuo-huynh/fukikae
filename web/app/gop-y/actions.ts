"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { call, Refused } from "../../lib/board";
import { supabase } from "../../lib/supabase";
import { safeNext } from "../../lib/words";

/** What a form gets back: nothing when it went well, or what to tell the person. */
export interface Said {
  error?: string;
  done?: true;
}
export interface Similar {
  id: number;
  title: string;
  status: string;
  votes: number;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const number = (form: FormData, name: string) => Number(form.get(name)) || 0;

async function attempt(name: string, args: Record<string, unknown>): Promise<Said> {
  try {
    await call(name, args);
  } catch (e) {
    if (e instanceof Refused) {
      if (e.code === "no_name") redirect("/gop-y/tai-khoan");
      return { error: e.message };
    }
    console.error(e);
    return { error: "Chưa gửi được. Bạn thử lại sau ít phút nhé." };
  }
  revalidatePath("/gop-y", "layout");
  return { done: true };
}

export async function signIn(form: FormData) {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${host}`;
  const { data, error } = await (await supabase()).auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/gop-y/xac-nhan?next=${encodeURIComponent(safeNext(form.get("next")))}`, scopes: "openid email" },
  });
  redirect(error ? "/gop-y/tai-khoan?loi=1" : data.url);
}

export async function signOut() {
  await (await supabase()).auth.signOut({ scope: "local" });
  redirect("/gop-y");
}

export async function setName(_: Said, form: FormData): Promise<Said> {
  const said = await attempt("set_name", { p_name: text(form, "name") });
  if (said.done && form.get("next")) redirect(safeNext(form.get("next")));
  return said;
}

export async function deleteAccount(_: Said, form: FormData): Promise<Said> {
  if (form.get("sure") !== "on") return { error: "Đánh dấu vào ô xác nhận trước." };
  const said = await attempt("delete_account", {});
  if (said.error) return said;
  await (await supabase()).auth.signOut({ scope: "local" });
  redirect("/gop-y");
}

export async function createPost(_: Said, form: FormData): Promise<Said> {
  const kind = text(form, "kind");
  let id: number;
  try {
    id = await call<number>("create_post", { p_kind: kind, p_title: text(form, "title"), p_body: text(form, "body"), p_app_version: kind === "bug" ? text(form, "version") : null });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error(e);
    return { error: "Chưa đăng được. Bài viết vẫn còn đây, bạn thử lại sau ít phút nhé." };
  }
  revalidatePath("/gop-y", "layout");
  redirect(`/gop-y/${id}`);
}

export async function similarPosts(title: string): Promise<Similar[]> {
  return title.trim().length < 5 ? [] : call<Similar[]>("similar_posts", { p_title: title.slice(0, 120) }).catch(() => []);
}

export const vote = async (id: number, on: boolean): Promise<Said> => attempt("set_vote", { p_id: id, p_on: on });
export const editPost = async (_: Said, f: FormData): Promise<Said> => attempt("edit_post", { p_id: number(f, "id"), p_title: text(f, "title"), p_body: text(f, "body") });
export const addComment = async (_: Said, f: FormData): Promise<Said> => attempt("add_comment", { p_post: number(f, "post"), p_body: text(f, "body") });
export const editComment = async (_: Said, f: FormData): Promise<Said> => attempt("edit_comment", { p_id: number(f, "id"), p_body: text(f, "body") });
export const deleteComment = async (_: Said, f: FormData): Promise<Said> => attempt("delete_comment", { p_id: number(f, "id") });
export async function deletePost(_: Said, f: FormData): Promise<Said> {
  const said = await attempt("delete_post", { p_id: number(f, "id") });
  if (said.done) redirect("/gop-y");
  return said;
}

export const setStatus = async (_: Said, f: FormData): Promise<Said> => attempt("set_status", { p_id: number(f, "id"), p_status: text(f, "status"), p_note: text(f, "note") });
export const setDuplicate = async (_: Said, f: FormData): Promise<Said> => attempt("set_duplicate", { p_id: number(f, "id"), p_original: number(f, "original") || null });
export const hidePost = async (_: Said, f: FormData): Promise<Said> => attempt("hide_post", { p_id: number(f, "id"), p_on: f.get("on") === "1" });
export const hideComment = async (_: Said, f: FormData): Promise<Said> => attempt("hide_comment", { p_id: number(f, "id"), p_on: f.get("on") === "1" });
export const blockMember = async (_: Said, f: FormData): Promise<Said> => attempt("block_member", { p_id: text(f, "member"), p_on: f.get("on") === "1" });
