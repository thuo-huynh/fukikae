import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Both are public by design: they only open what row level security and the granted functions allow.
export const SUPABASE_URL = process.env.SUPABASE_URL ?? "https://pndoaprphmequoiofdvs.supabase.co";
export const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_LvR8PRU1KpsdgmUWclm8qw_72zfGGdz";

/** A sleeping database must not keep a page waiting. */
export const patient: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) });

/** Supabase as the person making this request. */
export async function supabase() {
  const jar = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { fetch: patient },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (all) => {
        try {
          for (const { name, value, options } of all) jar.set(name, value, options);
        } catch {
          // Pages cannot set cookies; proxy.ts has already renewed the session.
        }
      },
    },
  });
}
