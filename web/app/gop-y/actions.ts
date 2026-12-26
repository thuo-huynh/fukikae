"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { call, Refused } from "../../lib/board";
import { supabase } from "../../lib/supabase";

/** What a form gets back: nothing when it went well, or what to tell the person. */
export interface Said {
  error?: string;
  done?: true;
}
const text = (form: FormData, name: string) => String(form.get(name) ?? "");
const number = (form: FormData, name: string) => Number(form.get(name)) || 0;

async function attempt(name: string, args: Record<string, unknown>): Promise<Said> {
  try {
    await call(name, args);
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error(e);
    return { error: "Chưa gửi được. Bạn thử lại sau ít phút nhé." };
  }
  revalidatePath("/gop-y", "layout");
  return { done: true };
}

/** Only the Owner has an account. */
export async function signIn(_: Said, form: FormData): Promise<Said> {
  const { error } = await (await supabase()).auth.signInWithPassword({ email: text(form, "email").trim(), password: text(form, "password") });
  if (error) return { error: error.code === "invalid_credentials" ? "Email hoặc mật khẩu chưa đúng." : "Chưa đăng nhập được. Bạn thử lại sau ít phút nhé." };
  revalidatePath("/gop-y", "layout");
  return { done: true };
}

export async function signOut() {
  await (await supabase()).auth.signOut({ scope: "local" });
  redirect("/gop-y");
}

export async function createPost(_: Said, form: FormData): Promise<Said> {
  let id: number;
  try {
    id = await call<number>("create_post", { p_title: text(form, "title"), p_body: text(form, "body"), p_name: text(form, "name"), p_app_version: text(form, "version") });
  } catch (e) {
    if (e instanceof Refused) return { error: e.message };
    console.error(e);
    return { error: "Chưa đăng được. Bài viết vẫn còn đây, bạn thử lại sau ít phút nhé." };
  }
  revalidatePath("/gop-y", "layout");
  redirect(`/gop-y/${id}`);
}

export const vote = async (id: number, on: boolean): Promise<Said> => attempt("set_vote", { p_id: id, p_on: on });
export const editPost = async (_: Said, f: FormData): Promise<Said> => attempt("edit_post", { p_id: number(f, "id"), p_title: text(f, "title"), p_body: text(f, "body") });
export const addComment = async (_: Said, f: FormData): Promise<Said> => attempt("add_comment", { p_post: number(f, "post"), p_body: text(f, "body"), p_name: text(f, "name") });
export const editComment = async (_: Said, f: FormData): Promise<Said> => attempt("edit_comment", { p_id: number(f, "id"), p_body: text(f, "body") });
export const deleteComment = async (_: Said, f: FormData): Promise<Said> => attempt("delete_comment", { p_id: number(f, "id") });
export async function deletePost(_: Said, f: FormData): Promise<Said> {
  const said = await attempt("delete_post", { p_id: number(f, "id") });
  if (said.done) redirect("/gop-y");
  return said;
}

export const setStatus = async (_: Said, f: FormData): Promise<Said> => attempt("set_status", { p_id: number(f, "id"), p_status: text(f, "status") });
export const hidePost = async (_: Said, f: FormData): Promise<Said> => attempt("hide_post", { p_id: number(f, "id"), p_on: f.get("on") === "1" });
export const hideComment = async (_: Said, f: FormData): Promise<Said> => attempt("hide_comment", { p_id: number(f, "id"), p_on: f.get("on") === "1" });
export const blockMember = async (_: Said, f: FormData): Promise<Said> => attempt("block_member", { p_id: text(f, "member"), p_on: f.get("on") === "1" });
