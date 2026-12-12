// docs/02-technical/codebase-structure-v2.md section 4
const ALL = [
  "contracts",
  "config",
  "core",
  "db",
  "events",
  "llm",
  "agents",
  "auth",
  "observability",
  "testing",
];

export const allowed = {
  contracts: [],
  config: ["contracts"],
  core: ["contracts", "config"],
  db: ["contracts"],
  events: ["contracts", "core", "db", "observability"],
  llm: ["contracts", "config", "observability"],
  agents: ["contracts", "config", "core", "llm"],
  auth: ["contracts"],
  observability: [],
  testing: ["contracts", "config", "core", "db"],
};

const framework = [
  "next",
  "next/*",
  "react",
  "react/*",
  "react-dom",
  "react-dom/*",
  "fastify",
  "@fastify/*",
];
const network = [
  "node:http",
  "node:https",
  "node:net",
  "node:fs",
  "pg",
  "ioredis",
  "kafkajs",
  "groq-sdk",
];
const group = (names) =>
  names.flatMap((n) => [`@briefready/${n}`, `@briefready/${n}/**`]);

/** The import restriction for one package, or for an app when the name is unknown. */
export function boundaries(name) {
  const apps = [
    "@briefready/web",
    "@briefready/api",
    "@briefready/realtime",
    "@briefready/workers",
  ];
  const patterns = [
    {
      group: [
        ...apps,
        ...apps.map((a) => `${a}/**`),
        "**/frontend/**",
        "**/backend/api/**",
        "**/backend/realtime/**",
        "**/backend/workers/**",
      ],
      message: "Packages and apps never import an app.",
    },
  ];
  if (name in allowed) {
    const forbidden = ALL.filter(
      (n) => n !== name && !allowed[name].includes(n),
    );
    if (forbidden.length)
      patterns.push({
        group: group(forbidden),
        message: `${name} may only import: ${allowed[name].join(", ") || "nothing internal"}.`,
      });
  }
  if (name === "core")
    patterns.push({
      group: [...framework, ...network],
      message: "core is pure: no framework, network or file access.",
    });
  return { "no-restricted-imports": ["error", { patterns }] };
}
