import { NextResponse, type NextRequest } from "next/server";
import { authConfig, supabase } from "@/server/auth";

export async function POST(request: NextRequest) {
  if (authConfig()) await (await supabase()).auth.signOut();
  // 303: the browser follows with a GET
  return NextResponse.redirect(new URL("/", request.url), 303);
}
