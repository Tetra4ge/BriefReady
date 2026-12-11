import {
  AnalysisResult,
  ApiError,
  type AnalyzeRequest,
} from "@briefready/contracts";

export type Failure = ApiError | { code: "NETWORK"; message: string };
export type Outcome =
  { result: AnalysisResult } | { error: Failure } | { aborted: true };

const NETWORK: Failure = {
  code: "NETWORK",
  message: "Couldn't reach BriefReady. Check your connection and try again.",
};

export async function requestAnalysis(
  body: AnalyzeRequest,
  signal?: AbortSignal,
  fetchFn: typeof fetch = fetch,
): Promise<Outcome> {
  try {
    const response = await fetchFn("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const data: unknown = await response.json();
    if (response.ok) {
      const result = AnalysisResult.safeParse(data);
      return result.success ? { result: result.data } : { error: NETWORK };
    }
    const error = ApiError.safeParse(data);
    return { error: error.success ? error.data : NETWORK };
  } catch {
    return signal?.aborted ? { aborted: true } : { error: NETWORK };
  }
}
