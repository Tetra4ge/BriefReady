import type { ReactNode } from "react";
import { SiteHeader } from "@/components/shell/shell";
import { buttonClass, column, cx } from "@/components/ui/cx";
import { WorkspaceNav } from "./nav";
import { WorkspaceProviders } from "./providers";

export default async function WorkspaceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;

  return (
    <WorkspaceProviders>
      <SiteHeader>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className={cx(buttonClass("dark"), "text-small")}
          >
            Sign out
          </button>
        </form>
      </SiteHeader>
      <div className="bg-surface-muted flex-1">
        <WorkspaceNav workspaceId={workspaceId} />
        <main className={cx(column, "py-8")}>{children}</main>
      </div>
    </WorkspaceProviders>
  );
}
