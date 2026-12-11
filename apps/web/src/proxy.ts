import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "@/server/auth";

/** Keeps the session fresh and sends visitors without one to sign in. */
export async function proxy(request: NextRequest) {
  const config = authConfig();
  let response = NextResponse.next({ request });
  const toSignIn = () => NextResponse.redirect(new URL("/signin", request.url));
  if (!config) return toSignIn();

  const client = createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list)
          response.cookies.set(name, value, options);
      },
    },
  });
  // verifies the token's signature; an expired one is refreshed first
  const { data } = await client.auth.getClaims();
  return data?.claims ? response : toSignIn();
}

// signed-in pages only: the public site and Quick analyse are untouched
export const config = { matcher: ["/app/:path*"] };
