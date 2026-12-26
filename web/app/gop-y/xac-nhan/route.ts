import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { me } from "../../../lib/board";
import { supabase } from "../../../lib/supabase";
import { safeNext } from "../../../lib/words";

/** Where Google sends people back to. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  const signedIn = code && !(await (await supabase()).auth.exchangeCodeForSession(code)).error;
  if (!signedIn) redirect("/gop-y/tai-khoan?loi=1");
  redirect((await me())?.name ? next : `/gop-y/tai-khoan?next=${encodeURIComponent(next)}`);
}
