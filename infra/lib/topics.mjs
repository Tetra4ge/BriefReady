import { readFileSync } from "node:fs";

const file = new URL("../redpanda/topics.json", import.meta.url);
const day = 24 * 60 * 60 * 1000;

/** Every topic the platform needs: each family and its dead-letter topic. */
export function topics() {
  const { families, deadLetterRetentionDays } = JSON.parse(
    readFileSync(file, "utf8"),
  );
  return families.flatMap(({ name, partitions, retentionDays }) => [
    { name, partitions, retentionMs: retentionDays * day },
    {
      name: `${name}.dlq`,
      partitions,
      retentionMs: deadLetterRetentionDays * day,
    },
  ]);
}

/** True when an `rpk topic create` left the topic in place. */
export const topicExists = ({ status, stdout, stderr }) =>
  status === 0 || /ALREADY_EXISTS/.test(stdout + stderr);
