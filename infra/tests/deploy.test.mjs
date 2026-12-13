import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { topics } from "../lib/topics.mjs";

const read = (path) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const compose = parse(read("infra/compose/compose.prod.yaml"), { merge: true });
const services = compose.services;
const names = Object.keys(services);

const MB = { m: 1, g: 1024 };
const megabytes = (value) => {
  const [, amount, unit] = /^(\d+(?:\.\d+)?)([mg])$/i.exec(String(value));
  return Number(amount) * MB[unit.toLowerCase()];
};

describe("compose.prod.yaml (the 4 GiB virtual machine)", () => {
  it("runs every service the platform needs", () => {
    expect(names).toEqual(
      expect.arrayContaining([
        "redpanda",
        "redis",
        "temporal",
        "api",
        "realtime",
        "workers",
        "extractor",
        "caddy",
      ]),
    );
  });

  it("caps the memory of every service so one cannot starve the rest", () => {
    for (const name of names)
      expect(
        services[name].mem_limit,
        `${name} has no mem_limit`,
      ).toBeDefined();
  });

  it("keeps the total of the limits under 3.2 GiB, leaving room for the system", () => {
    const total = names.reduce(
      (sum, n) => sum + megabytes(services[n].mem_limit),
      0,
    );
    expect(total).toBeLessThanOrEqual(3.2 * 1024);
  });

  it("publishes only the web ports of Caddy to the internet", () => {
    for (const name of names) {
      if (name === "caddy") continue;
      expect(services[name].ports, `${name} publishes a port`).toBeUndefined();
    }
    expect(services.caddy.ports).toEqual(
      expect.arrayContaining(["80:80", "443:443"]),
    );
  });

  it("keeps the container names the bootstrap script talks to", () => {
    expect(services.redpanda.container_name).toBe("br-redpanda");
    expect(services.temporal.container_name).toBe("br-temporal");
  });

  it("lets the backend listen outside its container and use the polling relay", () => {
    for (const name of ["api", "realtime", "workers"]) {
      const env = services[name].environment ?? {};
      expect(env.EVENT_RELAY, name).toBe("polling");
    }
    expect(services.api.environment.HOST).toBe("0.0.0.0");
    expect(services.api.environment.TRUST_PROXY).toBe("true");
    expect(services.api.environment.NODE_ENV).toBe("production");
  });

  it("points every service at the containers, not at localhost", () => {
    expect(services.api.environment.KAFKA_BROKERS).toBe("redpanda:9092");
    expect(services.api.environment.TEMPORAL_ADDRESS).toBe("temporal:7233");
    expect(services.api.environment.REDIS_URL).toBe("redis://redis:6379");
    expect(services.extractor.environment.INTERNAL_API_URL).toBe(
      "http://api:4000",
    );
  });

  it("waits for the broker and Temporal before starting the apps", () => {
    for (const name of ["api", "realtime", "workers", "extractor"])
      expect(services[name].depends_on?.redpanda?.condition, name).toBe(
        "service_healthy",
      );
    for (const name of ["api", "workers"])
      expect(services[name].depends_on?.temporal?.condition, name).toBe(
        "service_healthy",
      );
  });

  it("restarts every service after a crash or a reboot", () => {
    for (const name of names)
      expect(services[name].restart, name).toBe("unless-stopped");
  });

  it("takes every secret from the environment, never from the file", () => {
    expect(read("infra/compose/compose.prod.yaml")).not.toMatch(
      /gsk_|sb_secret_|eyJ[A-Za-z0-9_-]{10,}\./,
    );
  });
});

describe("Caddyfile", () => {
  const caddy = read("infra/caddy/Caddyfile");

  it("sends /api to the API and /realtime to the realtime service, stripping the prefix", () => {
    expect(caddy).toMatch(/handle_path \/api\/\*[\s\S]*reverse_proxy api:4000/);
    expect(caddy).toMatch(
      /handle_path \/realtime\/\*[\s\S]*reverse_proxy realtime:4100/,
    );
  });

  it("takes the public host name from the environment", () => {
    expect(caddy).toContain("{$SITE_ADDRESS}");
  });
});

describe("bootstrap script", () => {
  const script = read("infra/deploy/bootstrap.sh");

  it("creates topics from topics.json instead of repeating the list", () => {
    expect(script).toContain("infra/redpanda/topics.json");
    expect(topics().length).toBeGreaterThan(0);
  });

  it("creates the Temporal namespace from setup.json", () => {
    expect(script).toContain("infra/temporal/setup.json");
    expect(script).toMatch(/schedule create[\s\S]*retentionWorkflow/);
  });
});

describe("environment template for the server", () => {
  const template = read("infra/deploy/env.production.example");
  const documented = new Set(
    [...template.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]),
  );

  it("lists every variable that compose.prod.yaml reads from the environment", () => {
    const used = [
      ...read("infra/compose/compose.prod.yaml").matchAll(
        /\$\{([A-Z][A-Z0-9_]+)/g,
      ),
    ].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const name of used) expect(documented.has(name), name).toBe(true);
  });
});
