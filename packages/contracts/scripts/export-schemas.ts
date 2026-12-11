import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { exported } from "../src/schemas";

const dir = fileURLToPath(new URL("../schemas/", import.meta.url));
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}.gitkeep`, "");
for (const [name, schema] of Object.entries(exported))
  writeFileSync(
    `${dir}${name}.json`,
    JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n",
  );
console.log(`Exported ${Object.keys(exported).length} schemas`);
