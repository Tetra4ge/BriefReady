import {
  ChangeRole,
  CreateWorkspace,
  InviteMember,
  UpdateSettings,
} from "@briefready/contracts/v2";
import { withUser, workspaces } from "@briefready/db";
import type { z } from "zod";
import { inWorkspace, type Request } from "../context";
import { found, stale } from "../errors";

/** Called after sign-in: invitations first, then a personal workspace. */
export const session = (r: Request) =>
  withUser(r.db, r.user, async (tx) => {
    await workspaces.lockUser(tx, r.user.userId);
    await workspaces.acceptInvites(tx);
    let mine = await workspaces.listMine(tx);
    if (!mine.length) {
      await workspaces.create(tx, r.cause, "My workspace");
      mine = await workspaces.listMine(tx);
    }
    return { userId: r.user.userId, email: r.user.email, workspaces: mine };
  });

export const createWorkspace = (
  r: Request,
  body: z.infer<typeof CreateWorkspace>,
) => withUser(r.db, r.user, (tx) => workspaces.create(tx, r.cause, body.name));

export const getWorkspace = (r: Request) =>
  inWorkspace(r, "viewer", async (tx, id) => ({
    ...(await workspaces.findMine(tx, id))!,
    settings: await workspaces.settings(tx, id),
    members: await workspaces.members(tx, id),
    invites: await workspaces.invites(tx, id),
  }));

export const updateSettings = (
  r: Request,
  { revision, ...values }: z.infer<typeof UpdateSettings>,
) =>
  inWorkspace(
    r,
    "owner",
    async (tx, id) =>
      (await workspaces.updateSettings(tx, r.cause, id, revision, values)) ??
      stale(),
  );

export const inviteMember = (r: Request, body: z.infer<typeof InviteMember>) =>
  inWorkspace(r, "owner", (tx, id) =>
    workspaces.invite(tx, r.cause, id, body.email, body.role),
  );

export const changeRole = (r: Request, body: z.infer<typeof ChangeRole>) =>
  inWorkspace(r, "owner", async (tx, id) =>
    found(
      await workspaces.changeRole(
        tx,
        r.cause,
        id,
        r.params["userId"]!,
        body.role,
      ),
    ),
  );

export const removeMember = (r: Request) =>
  inWorkspace(r, "owner", async (tx, id) => {
    found(await workspaces.removeMember(tx, r.cause, id, r.params["userId"]!));
  });
