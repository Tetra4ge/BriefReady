import { config } from "@/config";

/** Never calls the provider, so anyone can open it freely. */
export function handleHealth(
  env: Record<string, string | undefined>,
): Response {
  return Response.json(
    {
      status: "ok",
      appVersion: env["NEXT_PUBLIC_APP_VERSION"] || "0.1.0",
      promptVersion: config.app.promptVersion,
      model: env["GEMINI_MODEL"] || config.app.llm.model,
      keyConfigured: Boolean(env["GEMINI_API_KEY"]),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
