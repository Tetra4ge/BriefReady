/** @typedef {{ name: string, url: string, healthy: boolean, logs: string }} Service */

/** @param {Service[]} services */
export function table(services) {
  const width = (key) => Math.max(...services.map((s) => s[key].length)) + 2;
  const name = width("name");
  return services
    .map(
      (s) =>
        `${s.name.padEnd(name)}${(s.healthy ? "healthy" : "down").padEnd(9)}${s.url}`,
    )
    .join("\n");
}

/** @param {Service[]} services */
export const failures = (services) =>
  services
    .filter((s) => !s.healthy)
    .map((s) => `${s.name} failed its health check: ${s.logs}`);
