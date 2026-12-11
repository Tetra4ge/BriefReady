"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authConfig, supabase } from "@/server/auth";

const callback = async () =>
  `${(await headers()).get("origin") ?? ""}/auth/callback`;

export async function emailLink(form: FormData) {
  const email = String(form.get("email") ?? "").trim();
  if (!authConfig() || !email) redirect("/signin?error=send");
  const { error } = await (
    await supabase()
  ).auth.signInWithOtp({
    email,
    options: { emailRedirectTo: await callback() },
  });
  redirect(error ? "/signin?error=send" : "/signin?sent=1");
}

export async function google() {
  if (!authConfig()) redirect("/signin?error=send");
  const { data, error } = await (
    await supabase()
  ).auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callback() },
  });
  redirect(error || !data.url ? "/signin?error=send" : data.url);
}
