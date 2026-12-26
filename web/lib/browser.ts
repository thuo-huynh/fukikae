import { SUPABASE_KEY, SUPABASE_URL } from "./public";

/**
 * Gives this browser an identity the first time it writes or Votes, so that people can go without an account.
 * Asked for from the browser, not our server: Supabase limits new identities by IP address, and through the server everyone would share one.
 */
export async function introduce(): Promise<boolean> {
  if (/(?:^|; )sb-/.test(document.cookie)) return true;
  const { createBrowserClient } = await import("@supabase/ssr");
  const { error } = await createBrowserClient(SUPABASE_URL, SUPABASE_KEY, { auth: { autoRefreshToken: false, detectSessionInUrl: false } }).auth.signInAnonymously();
  if (error) console.error(error);
  return !error;
}

export const NOT_INTRODUCED = "Chưa gửi được. Bạn thử lại sau ít phút nhé.";
