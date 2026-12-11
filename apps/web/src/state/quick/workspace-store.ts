import { createStore } from "zustand/vanilla";
import type {
  AnalysisResult,
  ApiError,
  Label,
  SlotId,
} from "@briefready/contracts";

export type Assumption = { id: string; slot: SlotId; text: string };
export type Filter = Label | "all";

type Data = {
  status: "idle" | "analysing" | "ready" | "error";
  requestText: string;
  result: AnalysisResult | null;
  error: ApiError | { code: "NETWORK"; message: string } | null;
  selectedId: string | null;
  filter: Filter;
  overrides: Record<string, Label>;
  assumptions: Assumption[];
  /** Keys are `q:<question id>`, `b:<slot id>` and `c:<entry id>`. */
  edits: Record<string, string>;
  questionOrder: string[];
  deletedQuestions: string[];
  addedQuestions: { id: string; text: string }[];
  dirty: boolean;
};

export type WorkspaceState = Data & {
  start(text: string): void;
  receive(result: AnalysisResult): void;
  fail(error: NonNullable<Data["error"]>): void;
  select(id: string | null): void;
  setFilter(filter: Filter): void;
  override(itemId: string, label: Label | null): void;
  addAssumption(slot: SlotId, text: string): void;
  updateAssumption(id: string, slot: SlotId, text: string): void;
  removeAssumption(id: string): void;
  edit(key: string, value: string): void;
  moveQuestion(ids: string[], id: string, by: number): void;
  deleteQuestion(id: string): void;
  restoreQuestion(id: string): void;
  addQuestion(text: string): void;
  reset(): void;
};

const initial: Data = {
  status: "idle",
  requestText: "",
  result: null,
  error: null,
  selectedId: null,
  filter: "all",
  overrides: {},
  assumptions: [],
  edits: {},
  questionOrder: [],
  deletedQuestions: [],
  addedQuestions: [],
  dirty: false,
};

/** Held in memory only: the request and the result are never written to storage. */
export const createWorkspaceStore = () => {
  let counter = 0;
  return createStore<WorkspaceState>()((set) => ({
    ...initial,
    start: (requestText) =>
      set({ ...initial, status: "analysing", requestText }),
    receive: (result) => set({ status: "ready", result }),
    fail: (error) => set({ status: "error", error }),
    select: (selectedId) => set({ selectedId }),
    setFilter: (filter) => set({ filter }),
    override: (itemId, label) =>
      set((s) => {
        const overrides = { ...s.overrides };
        if (label) overrides[itemId] = label;
        else delete overrides[itemId];
        return { overrides, dirty: true };
      }),
    addAssumption: (slot, text) =>
      set((s) => ({
        assumptions: [
          ...s.assumptions,
          {
            id: `assumption-${++counter}`,
            slot,
            text: text.trim().slice(0, 200),
          },
        ],
        dirty: true,
      })),
    updateAssumption: (id, slot, text) =>
      set((s) => ({
        assumptions: s.assumptions.map((a) =>
          a.id === id ? { id, slot, text: text.trim().slice(0, 200) } : a,
        ),
        dirty: true,
      })),
    removeAssumption: (id) =>
      set((s) => ({
        assumptions: s.assumptions.filter((a) => a.id !== id),
        dirty: true,
      })),
    edit: (key, value) =>
      set((s) => ({ edits: { ...s.edits, [key]: value }, dirty: true })),
    moveQuestion: (ids, id, by) =>
      set(() => {
        const order = [...ids];
        const from = order.indexOf(id);
        const to = Math.max(0, Math.min(order.length - 1, from + by));
        order.splice(to, 0, ...order.splice(from, 1));
        return { questionOrder: order, dirty: true };
      }),
    deleteQuestion: (id) =>
      set((s) => ({
        deletedQuestions: [...s.deletedQuestions, id],
        dirty: true,
      })),
    restoreQuestion: (id) =>
      set((s) => ({
        deletedQuestions: s.deletedQuestions.filter((d) => d !== id),
      })),
    addQuestion: (text) =>
      set((s) => ({
        addedQuestions: [
          ...s.addedQuestions,
          { id: `q-own-${++counter}`, text: text.trim() },
        ],
        dirty: true,
      })),
    reset: () => set(initial),
  }));
};
