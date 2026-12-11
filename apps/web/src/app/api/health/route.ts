import { handleHealth } from "@/lib/server/health";

export const dynamic = "force-dynamic";

export function GET() {
  return handleHealth(process.env);
}
