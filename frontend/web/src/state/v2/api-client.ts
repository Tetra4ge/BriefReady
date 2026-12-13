import type {
  AddAssumption,
  ApiV2ErrorCode,
  Call,
  CallDetail,
  CallStarted,
  EditQuestion,
  EndCallResult,
  HideItem,
  Item,
  OverrideItem,
  Question,
  QuickImport,
  QuickImportResult,
  StartCall,
} from "@briefready/contracts/v2";
import type { z } from "zod";

export const CONFLICT_TOAST_MESSAGE =
  "Someone else changed this; showing the latest.";

export class ApiV2ClientError extends Error {
  readonly code: ApiV2ErrorCode;
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly traceId?: string;

  constructor(input: {
    code: ApiV2ErrorCode;
    message: string;
    status: number;
    retryAfterSeconds?: number;
    traceId?: string;
  }) {
    super(input.message);
    this.name = "ApiV2ClientError";
    this.code = input.code;
    this.status = input.status;
    this.retryAfterSeconds = input.retryAfterSeconds;
    this.traceId = input.traceId;
  }

  get isConflict(): boolean {
    return this.code === "CONFLICT";
  }
}

export type ApiClientOptions = {
  baseUrl?: string;
  getAccessToken: () => Promise<string | null> | string | null;
  fetchImpl?: typeof fetch;
};

type ErrorEnvelope = {
  error?: {
    code?: ApiV2ErrorCode;
    message?: string;
    retryAfterSeconds?: number;
    traceId?: string;
  };
};

export function createApiV2Client(options: ApiClientOptions) {
  const baseUrl = (
    options.baseUrl ??
    process.env.NEXT_PUBLIC_API_URL ??
    "http://localhost:4000"
  ).replace(/\/$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;

  async function request<T>(
    path: string,
    init: {
      method?: "GET" | "POST" | "PATCH" | "DELETE";
      body?: unknown;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    const token = await options.getAccessToken();
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (init.body !== undefined) headers["content-type"] = "application/json";

    const response = await fetchImpl(`${baseUrl}${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    });

    if (response.status === 204) return undefined as T;

    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const env = (payload ?? {}) as ErrorEnvelope;
      throw new ApiV2ClientError({
        code: env.error?.code ?? "INTERNAL",
        message: env.error?.message ?? "Request failed.",
        status: response.status,
        retryAfterSeconds: env.error?.retryAfterSeconds,
        traceId: env.error?.traceId,
      });
    }

    return payload as T;
  }

  const projectPath = (workspaceId: string, projectId: string) =>
    `/v1/workspaces/${workspaceId}/projects/${projectId}`;

  return {
    request,

    requestRealtimeTicket: (workspaceId?: string) =>
      request<{ ticket: string; expiresInSeconds: number }>(
        "/v1/realtime/ticket",
        {
          method: "POST",
          body: workspaceId ? { workspaceId } : {},
        },
      ),

    overrideItem: (
      workspaceId: string,
      projectId: string,
      itemId: string,
      body: z.infer<typeof OverrideItem>,
    ) =>
      request<z.infer<typeof Item>>(
        `${projectPath(workspaceId, projectId)}/items/${itemId}/override`,
        { method: "PATCH", body },
      ),

    hideItem: (
      workspaceId: string,
      projectId: string,
      itemId: string,
      body: z.infer<typeof HideItem>,
    ) =>
      request<z.infer<typeof Item>>(
        `${projectPath(workspaceId, projectId)}/items/${itemId}/hide`,
        { method: "PATCH", body },
      ),

    addAssumption: (
      workspaceId: string,
      projectId: string,
      body: z.infer<typeof AddAssumption>,
    ) =>
      request<z.infer<typeof Item>>(
        `${projectPath(workspaceId, projectId)}/items/assumptions`,
        { method: "POST", body },
      ),

    editQuestion: (
      workspaceId: string,
      projectId: string,
      questionId: string,
      body: z.infer<typeof EditQuestion>,
    ) =>
      request<z.infer<typeof Question>>(
        `${projectPath(workspaceId, projectId)}/questions/${questionId}`,
        { method: "PATCH", body },
      ),

    reorderQuestions: (
      workspaceId: string,
      projectId: string,
      questionIds: string[],
    ) =>
      request<z.infer<typeof Question>[]>(
        `${projectPath(workspaceId, projectId)}/questions/reorder`,
        { method: "POST", body: { questionIds } },
      ),

    quickImport: (
      workspaceId: string,
      body: z.infer<typeof QuickImport>,
    ) =>
      request<z.infer<typeof QuickImportResult>>(
        `/v1/workspaces/${workspaceId}/quick-import`,
        { method: "POST", body },
      ),

    listCalls: (workspaceId: string, projectId: string) =>
      request<z.infer<typeof Call>[]>(
        `${projectPath(workspaceId, projectId)}/calls`,
      ),

    getCall: (workspaceId: string, projectId: string, callId: string) =>
      request<z.infer<typeof CallDetail>>(
        `${projectPath(workspaceId, projectId)}/calls/${callId}`,
      ),

    startCall: (
      workspaceId: string,
      projectId: string,
      body: z.infer<typeof StartCall>,
    ) =>
      request<z.infer<typeof CallStarted>>(
        `${projectPath(workspaceId, projectId)}/calls`,
        { method: "POST", body },
      ),

    endCall: (workspaceId: string, projectId: string, callId: string) =>
      request<z.infer<typeof EndCallResult>>(
        `${projectPath(workspaceId, projectId)}/calls/${callId}/end`,
        { method: "POST" },
      ),
  };
}

export type ApiV2Client = ReturnType<typeof createApiV2Client>;
