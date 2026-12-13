import Link from "next/link";
import type { ReactNode } from "react";
import { column, cx } from "@/components/ui/ui";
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
      <div className="bg-surface-muted min-h-screen">
        <nav
          aria-label="Workspace navigation"
          className="border-border bg-surface border-b"
        >
          <div className={cx(column, "flex items-center gap-6 py-3 text-sm")}>
            <Link href="/app" className="font-heading font-semibold">
              Workspaces
            </Link>
            <Link
              href={`/app/workspaces/${workspaceId}/projects`}
              className="hover:underline"
            >
              Projects
            </Link>
            <Link
              href={`/app/workspaces/${workspaceId}/past-projects`}
              className="hover:underline"
            >
              Past projects
            </Link>
            <Link
              href={`/app/workspaces/${workspaceId}/settings`}
              className="hover:underline"
            >
              Settings
            </Link>
          </div>
        </nav>
        <main className={cx(column, "py-6")}>{children}</main>
      </div>
    </WorkspaceProviders>
  );
}
