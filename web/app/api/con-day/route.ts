import { createClient } from "@supabase/supabase-js";
import { patient, SUPABASE_KEY, SUPABASE_URL } from "../../../lib/supabase";

export const dynamic = "force-dynamic";

/** Called once a day by Vercel (vercel.json): a free Supabase project sleeps after a quiet week. */
export async function GET() {
  const { error } = await createClient(SUPABASE_URL, SUPABASE_KEY, { global: { fetch: patient }, auth: { persistSession: false } }).rpc("list_posts");
  return Response.json({ awake: !error }, { status: error ? 503 : 200 });
}
