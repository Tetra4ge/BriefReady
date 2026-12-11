import type { Metadata } from "next";
import { Page } from "@/components/marketing/page";
import { buttonClass } from "@/components/ui/cx";
import { authConfig } from "@/server/auth";
import { emailLink, google } from "./actions";

export const metadata: Metadata = { title: "Sign in · BriefReady" };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  send: "We could not send the link. Check the address and try again.",
  link: "That sign-in link did not work. It may have expired or been used. Ask for a new one.",
};

export default async function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const { sent, error } = await searchParams;
  return (
    <Page title="Sign in">
      {!authConfig() ? (
        <p>
          Sign-in is not set up on this site yet. You can still analyse a
          request without an account.
        </p>
      ) : (
        <div className="space-y-6">
          {error && ERRORS[error] && <p role="alert">{ERRORS[error]}</p>}
          {sent && (
            <p role="status">
              Check your email for a sign-in link. Open it in this browser.
            </p>
          )}
          <form action={emailLink} className="space-y-3">
            <label className="block space-y-1">
              <span className="font-semibold">Email</span>
              <input
                type="email"
                name="email"
                required
                autoComplete="email"
                className="rounded-card border-border bg-surface block min-h-10 w-full max-w-sm border px-3"
              />
            </label>
            <button type="submit" className={buttonClass("primary")}>
              Email me a sign-in link
            </button>
          </form>
          {process.env.NEXT_PUBLIC_AUTH_GOOGLE === "true" && (
            <form action={google}>
              <button type="submit" className={buttonClass()}>
                Continue with Google
              </button>
            </form>
          )}
        </div>
      )}
    </Page>
  );
}
