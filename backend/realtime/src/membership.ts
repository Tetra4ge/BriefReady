import { projects, withUser, type Db } from "@briefready/db";

export type MembershipChecker = (
  userId: string,
  projectId: string,
  workspaceId?: string,
) => Promise<boolean>;

/**
 * Verifies project membership under row-level security (`withUser`).
 * Returns false if the user is not a member of the project's workspace.
 */
export function createDbMembershipChecker(db: Db): MembershipChecker {
  return async (userId: string, projectId: string, workspaceId?: string) => {
    try {
      const found = await withUser(db, { userId }, async (tx) => {
        if (workspaceId) {
          return projects.get(tx, workspaceId, projectId);
        }
        return tx
          .selectFrom("project")
          .select("id")
          .where("id", "=", projectId)
          .executeTakeFirst();
      });
      return Boolean(found);
    } catch {
      return false;
    }
  };
}
