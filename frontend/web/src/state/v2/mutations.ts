import type { Item, Question } from "@briefready/contracts/v2";
import type { Label, SlotId } from "@briefready/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import {
  ApiV2ClientError,
  CONFLICT_TOAST_MESSAGE,
  type ApiV2Client,
} from "./api-client";
import { queryKeys } from "./query-keys";

type ItemDto = z.infer<typeof Item>;
type QuestionDto = z.infer<typeof Question>;

export type ToastHandler = (message: string) => void;

export type ProjectMutationDeps = {
  api: ApiV2Client;
  workspaceId: string;
  projectId: string;
  onToast?: ToastHandler;
};

function isConflictError(error: unknown): boolean {
  return error instanceof ApiV2ClientError && error.isConflict;
}

function handleConflictToast(error: unknown, onToast?: ToastHandler): void {
  if (isConflictError(error)) {
    onToast?.(CONFLICT_TOAST_MESSAGE);
  }
}

/** Optimistically overrides an item's label; rolls back and toasts on CONFLICT. */
export function useOverrideItem(deps: ProjectMutationDeps) {
  const queryClient = useQueryClient();
  const key = queryKeys.items(deps.workspaceId, deps.projectId);

  return useMutation({
    mutationFn: (input: { itemId: string; revision: number; label: Label }) =>
      deps.api.overrideItem(deps.workspaceId, deps.projectId, input.itemId, {
        revision: input.revision,
        label: input.label,
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ItemDto[]>(key);
      queryClient.setQueryData<ItemDto[]>(key, (curr) =>
        curr?.map((item) =>
          item.id === input.itemId
            ? {
                ...item,
                current: {
                  ...item.current,
                  label: input.label,
                  overridden: true,
                  changedBy: "user",
                },
              }
            : item,
        ),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(key, context.previous);
      }
      handleConflictToast(error, deps.onToast);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.brief(deps.workspaceId, deps.projectId),
      });
    },
  });
}

/** Optimistically edits a question's text; rolls back and toasts on CONFLICT. */
export function useEditQuestion(deps: ProjectMutationDeps) {
  const queryClient = useQueryClient();
  const key = queryKeys.questions(deps.workspaceId, deps.projectId);

  return useMutation({
    mutationFn: (input: {
      questionId: string;
      revision: number;
      text: string;
    }) =>
      deps.api.editQuestion(
        deps.workspaceId,
        deps.projectId,
        input.questionId,
        { revision: input.revision, text: input.text },
      ),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<QuestionDto[]>(key);
      queryClient.setQueryData<QuestionDto[]>(key, (curr) =>
        curr?.map((q) =>
          q.id === input.questionId
            ? { ...q, text: input.text, userEdited: true }
            : q,
        ),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(key, context.previous);
      }
      handleConflictToast(error, deps.onToast);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** Optimistically reorders questions; rolls back and toasts on CONFLICT. */
export function useReorderQuestions(deps: ProjectMutationDeps) {
  const queryClient = useQueryClient();
  const key = queryKeys.questions(deps.workspaceId, deps.projectId);

  return useMutation({
    mutationFn: (questionIds: string[]) =>
      deps.api.reorderQuestions(deps.workspaceId, deps.projectId, questionIds),
    onMutate: async (questionIds) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<QuestionDto[]>(key);
      if (previous) {
        const byId = new Map(previous.map((q) => [q.id, q]));
        const reordered: QuestionDto[] = [];
        questionIds.forEach((id, index) => {
          const item = byId.get(id);
          if (item) reordered.push({ ...item, position: index });
        });
        for (const q of previous) {
          if (!questionIds.includes(q.id)) {
            reordered.push({ ...q, position: reordered.length });
          }
        }
        queryClient.setQueryData(key, reordered);
      }
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(key, context.previous);
      }
      handleConflictToast(error, deps.onToast);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
}

/** Optimistically adds an assumption item; rolls back and toasts on CONFLICT. */
export function useAddAssumption(deps: ProjectMutationDeps) {
  const queryClient = useQueryClient();
  const key = queryKeys.items(deps.workspaceId, deps.projectId);

  return useMutation({
    mutationFn: (input: { slot: SlotId; summary: string }) =>
      deps.api.addAssumption(deps.workspaceId, deps.projectId, input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ItemDto[]>(key);
      const optimisticItem: ItemDto = {
        id: `optimistic-${Date.now()}`,
        slot: input.slot,
        isAssumption: true,
        hidden: false,
        revision: 1,
        current: {
          id: `optimistic-ver-${Date.now()}`,
          number: 1,
          label: "assumption",
          summary: input.summary,
          reason: "Added by you",
          origin: "user",
          changedBy: "user",
          overridden: false,
          createdAt: new Date().toISOString(),
          evidence: [],
        },
      };
      queryClient.setQueryData<ItemDto[]>(key, (curr) => [
        ...(curr ?? []),
        optimisticItem,
      ]);
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(key, context.previous);
      }
      handleConflictToast(error, deps.onToast);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.brief(deps.workspaceId, deps.projectId),
      });
    },
  });
}

/** Optimistically hides or restores an item/assumption; rolls back and toasts on CONFLICT. */
export function useHideItem(deps: ProjectMutationDeps) {
  const queryClient = useQueryClient();
  const key = queryKeys.items(deps.workspaceId, deps.projectId);

  return useMutation({
    mutationFn: (input: {
      itemId: string;
      revision: number;
      hidden: boolean;
    }) =>
      deps.api.hideItem(deps.workspaceId, deps.projectId, input.itemId, {
        revision: input.revision,
        hidden: input.hidden,
      }),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ItemDto[]>(key);
      queryClient.setQueryData<ItemDto[]>(key, (curr) =>
        curr?.map((item) =>
          item.id === input.itemId ? { ...item, hidden: input.hidden } : item,
        ),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(key, context.previous);
      }
      handleConflictToast(error, deps.onToast);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.brief(deps.workspaceId, deps.projectId),
      });
    },
  });
}
