/** The workers run under the `br_internal` role; one URL still works in the cloud. */
export function workersDatabaseUrl(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  return env["INTERNAL_DATABASE_URL"] ?? env["DATABASE_URL"];
}
