import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_KEY, SUPABASE_URL } from "./lib/public";
import { patient } from "./lib/supabase";

/** Renews the session of a Member. Only on the board: the landing page never needs the database. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) return response;
  const client = createServerClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { fetch: patient },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (all, headers) => {
        for (const { name, value } of all) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of all) response.cookies.set(name, value, options);
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });
  await client.auth.getClaims().catch(() => null);
  return response;
}

export const config = { matcher: ["/gop-y", "/gop-y/:path*"] };
