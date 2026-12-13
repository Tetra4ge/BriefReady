import {
  briefs,
  changeRequests,
  items,
  questions,
  sources,
} from "@briefready/db";
import { inProject, type Request } from "../context";
import { found } from "../errors";

/** Everything stored about one project, for the person it belongs to. */
export const exportProject = (r: Request) =>
  inProject(r, "viewer", async (tx, scope, project) => {
    const list = await sources.list(tx, scope.projectId);
    const detailed = [];
    for (const s of list)
      detailed.push(found(await sources.detail(tx, scope.projectId, s.id)));
    return JSON.parse(
      JSON.stringify({
        exportedAt: new Date(),
        project,
        sources: detailed,
        items: await items.list(tx, scope.projectId),
        questions: await questions.list(tx, scope.projectId),
        briefVersions: await briefs.list(tx, scope.projectId),
        changeRequests: await changeRequests.list(tx, scope.projectId),
      }),
    );
  });
