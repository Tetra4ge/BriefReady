import type { Metadata } from "next";
import { AuthPage } from "@/components/marketing/page";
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
    <AuthPage
      title="Sign in"
      intro="We email you a one-time link. No password to remember."
    >
      {!authConfig() ? (
        <p>
          Sign-in is not set up on this site yet. You can still analyse a
          request without an account.
        </p>
      ) : (
        <div className="space-y-5">
          {error && ERRORS[error] && (
            <p
              role="alert"
              className="rounded-card bg-label-missing-bg text-label-missing px-3 py-2"
            >
              {ERRORS[error]}
            </p>
          )}
          {sent && (
            <p
              role="status"
              className="rounded-card bg-label-confirmed-bg text-label-confirmed px-3 py-2"
            >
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
                className="rounded-card border-border bg-surface focus:border-brand-yellow block min-h-11 w-full border-2 px-3"
              />
            </label>
            <button
              type="submit"
              className={`${buttonClass("primary")} w-full`}
            >
              Email me a sign-in link
            </button>
          </form>
          {process.env.NEXT_PUBLIC_AUTH_GOOGLE === "true" && (
            <form action={google}>
              <button type="submit" className={`${buttonClass()} w-full`}>
                Continue with Google
              </button>
            </form>
          )}
        </div>
      )}
    </AuthPage>
  );
}
