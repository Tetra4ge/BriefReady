import { writeFileSync } from "node:fs";
import { document } from "./document";

writeFileSync(new URL("../openapi.json", import.meta.url), await document());
