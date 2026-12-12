import type {
  ExtractionComplete,
  ExtractionFail,
} from "@briefready/contracts/v2";
import { sources, withInternal } from "@briefready/db";
import type { Request } from "../context";
import { fail, found } from "../errors";

const CAUSE = (r: Request) => ({
  actor: { kind: "system" as const, id: "extractor" },
  traceParent: r.cause.traceParent,
});

export async function beginExtraction(r: Request) {
  const sourceId = r.params["sourceId"]!;
  const row = await withInternal(r.db, (tx) =>
    sources.beginExtraction(tx, sourceId),
  );
  if (!row) {
    return fail("CONFLICT", "Source is not pending extraction.");
  }
  return row;
}

export async function completeExtraction(
  r: Request,
  body: ExtractionComplete,
) {
  const sourceId = r.params["sourceId"]!;
  return found(
    await withInternal(r.db, (tx) =>
      sources.completeExtraction(tx, CAUSE(r), sourceId, body),
    ),
  );
}

export async function failExtraction(r: Request, body: ExtractionFail) {
  const sourceId = r.params["sourceId"]!;
  return found(
    await withInternal(r.db, (tx) =>
      sources.failExtraction(
        tx,
        CAUSE(r),
        sourceId,
        body.reasonCode,
        body.message,
      ),
    ),
  );
}
