"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { column, cx } from "@/components/ui/cx";

/** Workspace tabs with the current one marked. */
export function WorkspaceNav({ workspaceId }: { workspaceId: string }) {
  const pathname = usePathname();
  const base = `/app/workspaces/${workspaceId}`;
  const tabs = [
    ["Projects", `${base}/projects`],
    ["Past projects", `${base}/past-projects`],
    ["Settings", `${base}/settings`],
  ] as const;
  return (
    <nav
      aria-label="Workspace navigation"
      className="border-border bg-surface sticky top-16 z-20 border-b"
    >
      <div className={cx(column, "flex items-center gap-1 overflow-x-auto")}>
        <Link
          href="/app"
          className="text-text-secondary hover:text-text-primary mr-3 flex min-h-12 items-center text-sm"
        >
          ← Workspaces
        </Link>
        {tabs.map(([label, href]) => {
          const current = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={current ? "page" : undefined}
              className={cx(
                "flex min-h-12 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors",
                current
                  ? "border-brand-yellow text-text-primary"
                  : "text-text-secondary hover:text-text-primary border-transparent",
              )}
            >
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
