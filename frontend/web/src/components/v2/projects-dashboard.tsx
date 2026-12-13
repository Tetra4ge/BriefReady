"use client";

import type { Project, ProjectStatus } from "@briefready/contracts/v2";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { z } from "zod";
import { Button, Modal, PageHeading, cx } from "@/components/ui/ui";

type ProjectDto = z.infer<typeof Project>;

export type DashboardProject = ProjectDto & {
  clientName?: string;
  unreadCount?: number;
};

const STATUS_TONE: Record<string, string> = {
  discovery: "bg-info-bg text-info",
  awaiting_client: "bg-label-unclear-bg text-label-unclear",
  ready: "bg-label-confirmed-bg text-label-confirmed",
  awaiting_signature: "bg-label-assumption-bg text-label-assumption",
  signed: "bg-label-confirmed-bg text-label-confirmed",
};

type Filter = ProjectStatus | "all" | "changes";

const STATUS_FILTERS: Array<{ id: Filter; label: string }> = [
  { id: "all", label: "All" },
  { id: "discovery", label: "Discovery" },
  { id: "awaiting_client", label: "Awaiting client" },
  { id: "ready", label: "Ready" },
  { id: "awaiting_signature", label: "Awaiting signature" },
  { id: "signed", label: "Signed" },
  { id: "changes", label: "Has change requests" },
];

export function ProjectsDashboard({
  projects,
  onOpenProject,
  onCreateProject,
}: {
  projects: DashboardProject[];
  onOpenProject: (projectId: string) => void;
  onCreateProject: (input: {
    title: string;
    clientName: string;
  }) => Promise<void> | void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [clientName, setClientName] = useState("");

  const visible =
    filter === "all"
      ? projects
      : filter === "changes"
        ? projects.filter((p) => (p.openChangeRequests ?? 0) > 0)
        : projects.filter((p) => p.status === filter);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !clientName.trim()) return;
    await onCreateProject({
      title: title.trim(),
      clientName: clientName.trim(),
    });
    setTitle("");
    setClientName("");
    setCreateOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeading
        title="Projects"
        description={`${projects.length} ${projects.length === 1 ? "project" : "projects"} in this workspace`}
      >
        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden className="size-4" />
          New project
        </Button>
      </PageHeading>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter projects by status"
          className="flex flex-wrap gap-2"
        >
          {STATUS_FILTERS.map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={cx(
                  "rounded-chip text-small border px-3 py-1.5 font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                  active
                    ? "border-brand-yellow bg-brand-yellow-soft text-brand-charcoal"
                    : "border-border bg-surface text-text-secondary hover:bg-surface-muted",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-dialog border-border bg-surface border border-dashed p-10 text-center">
          <p className="font-heading text-h3 font-semibold">
            No projects match this filter yet
          </p>
          <p className="text-small text-text-secondary mt-1">
            Change the filter, or start a new project from a client message.
          </p>
        </div>
      ) : (
        <ul
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          aria-label="Projects"
        >
          {visible.map((project) => (
            <li key={project.id}>
              <button
                type="button"
                onClick={() => onOpenProject(project.id)}
                className="rounded-dialog border-border bg-surface shadow-card lift hover:border-brand-yellow h-full w-full border p-5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-heading text-h3 font-semibold">
                      {project.title}
                    </h3>
                    <p className="text-small text-text-secondary mt-0.5">
                      {project.clientName ?? "Client"}
                    </p>
                    <span
                      className={cx(
                        "rounded-chip text-small mt-2 inline-block px-2 py-0.5 font-semibold capitalize",
                        STATUS_TONE[project.status] ??
                          "bg-surface-muted text-text-secondary",
                      )}
                    >
                      {project.status.replaceAll("_", " ")}
                    </span>
                  </div>
                  {(project.openChangeRequests ?? 0) > 0 && (
                    <span className="rounded-chip bg-label-unclear-bg text-label-unclear text-small px-2 py-0.5 font-semibold">
                      {project.openChangeRequests} change{" "}
                      {project.openChangeRequests === 1
                        ? "request"
                        : "requests"}
                    </span>
                  )}
                  {(project.unreadCount ?? 0) > 0 && (
                    <span className="rounded-chip bg-brand-yellow text-brand-charcoal text-small px-2 py-0.5 font-semibold">
                      {project.unreadCount} new
                    </span>
                  )}
                </div>

                <div className="mt-4">
                  <div className="bg-surface-muted h-2 w-full overflow-hidden rounded-full">
                    <div
                      className="bg-label-confirmed h-full transition-all"
                      style={{ width: `${project.readinessPercent}%` }}
                    />
                  </div>
                  <p className="text-small text-text-secondary mt-1">
                    {project.readinessPercent}% ready · Created{" "}
                    {new Date(project.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create project"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <label className="text-small block space-y-1">
            <span className="font-medium">Project title</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Bakery website"
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>
          <label className="text-small block space-y-1">
            <span className="font-medium">Client name</span>
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ananya Rao"
              className="rounded-card border-border bg-surface w-full border px-3 py-2 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">
              Create project
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
