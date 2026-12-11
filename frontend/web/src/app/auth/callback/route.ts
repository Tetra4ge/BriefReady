import { NextResponse, type NextRequest } from "next/server";
import { authConfig, supabase } from "@/server/auth";

/** Where the magic link and Google return. Always lands on a fixed page. */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const to = (path: string) =>
    NextResponse.redirect(new URL(path, request.url));
  if (!code || !authConfig()) return to("/signin?error=link");
  const { error } = await (await supabase()).auth.exchangeCodeForSession(code);
  return to(error ? "/signin?error=link" : "/app");
}
