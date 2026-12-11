import { describe, expect, it } from "vitest";
import { topics, topicExists } from "../lib/topics.mjs";
import { failures, table } from "../lib/status.mjs";

const day = 24 * 60 * 60 * 1000;

describe("topics (events-v2.md section 2)", () => {
  const byName = Object.fromEntries(topics().map((t) => [t.name, t]));

  it("lists the six families with their partitions and retention", () => {
    expect(byName["br.sources"]).toMatchObject({
      partitions: 6,
      retentionMs: 7 * day,
    });
    expect(byName["br.calls"]).toMatchObject({
      partitions: 6,
      retentionMs: day,
    });
    expect(byName["br.analysis"]).toMatchObject({
      partitions: 6,
      retentionMs: 7 * day,
    });
    expect(byName["br.client"]).toMatchObject({
      partitions: 3,
      retentionMs: 7 * day,
    });
    expect(byName["br.briefs"]).toMatchObject({
      partitions: 3,
      retentionMs: 30 * day,
    });
    expect(byName["br.system"]).toMatchObject({
      partitions: 1,
      retentionMs: 7 * day,
    });
  });

  it("gives every family a dead-letter topic kept for 30 days", () => {
    expect(topics()).toHaveLength(12);
    expect(byName["br.calls.dlq"]).toMatchObject({
      partitions: 6,
      retentionMs: 30 * day,
    });
  });
});

describe("status", () => {
  const services = [
    {
      name: "Redpanda",
      url: "localhost:19092",
      healthy: false,
      logs: "docker logs br-redpanda",
    },
    {
      name: "Redis",
      url: "localhost:16379",
      healthy: true,
      logs: "docker logs br-redis",
    },
  ];

  it("prints one row per service", () => {
    const text = table(services);
    expect(text).toMatch(/Redpanda\s+down\s+localhost:19092/);
    expect(text).toMatch(/Redis\s+healthy\s+localhost:16379/);
  });

  it("names each failed service and the command that shows its logs", () => {
    expect(failures(services)).toEqual([
      "Redpanda failed its health check: docker logs br-redpanda",
    ]);
    expect(failures([services[1]])).toEqual([]);
  });
});

describe("creating topics again", () => {
  it("treats an existing topic as success, and anything else as failure", () => {
    expect(
      topicExists({ status: 0, stdout: "br.system  OK", stderr: "" }),
    ).toBe(true);
    expect(
      topicExists({
        status: 1,
        stdout: "br.system  TOPIC_ALREADY_EXISTS: ...",
        stderr: "",
      }),
    ).toBe(true);
    expect(
      topicExists({ status: 1, stdout: "", stderr: "unable to connect" }),
    ).toBe(false);
  });
});
