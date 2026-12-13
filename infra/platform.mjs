// npm run platform:up | platform:down | platform:reset | platform:status
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { backendEnv, mergeEnv, parseEnv, webEnv } from "./lib/env-files.mjs";
import { failures, table } from "./lib/status.mjs";
import { topicExists, topics } from "./lib/topics.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dbDir = `${root}backend/db`;
const composeEnv = `${root}infra/compose/.env`;
const observability = process.env.BR_OBSERVABILITY !== "off";
const EXCLUDE =
  "imgproxy,logflare,vector,supavisor,postgrest,realtime,edge-runtime";

function run(command, args, { cwd = root, quiet = false, input } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    input,
    encoding: "utf8",
    stdio: quiet || input ? "pipe" : "inherit",
    shell: process.platform === "win32" && command.endsWith(".cmd"),
  });
  if (result.status !== 0)
    throw new Error(
      `${command} ${args.join(" ")} failed\n${result.stderr ?? ""}`,
    );
  return result.stdout;
}

const supabaseBin = `${root}node_modules/.bin/supabase${process.platform === "win32" ? ".cmd" : ""}`;
const supabase = (args, options) =>
  run(supabaseBin, args, { cwd: dbDir, ...options });

const compose = (args, options) =>
  run(
    "docker",
    [
      "compose",
      "-f",
      "infra/compose/compose.yaml",
      "--env-file",
      composeEnv,
      ...args,
    ],
    options,
  );

const psql = (sql) =>
  run(
    "docker",
    [
      "exec",
      "-i",
      "supabase_db_briefready",
      "psql",
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-At",
    ],
    { input: sql },
  );

/** Local-only passwords, made once per machine and never committed. */
function secrets() {
  if (!existsSync(composeEnv)) {
    const lines = [
      "DEBEZIUM_DB_PASSWORD",
      "API_DB_PASSWORD",
      "INTERNAL_DB_PASSWORD",
    ].map((name) => `${name}=${randomBytes(18).toString("hex")}`);
    writeFileSync(composeEnv, lines.join("\n") + "\n", { mode: 0o600 });
  }
  return Object.fromEntries(
    readFileSync(composeEnv, "utf8")
      .trim()
      .split("\n")
      .map((l) => l.split("=")),
  );
}

function setPasswords(env) {
  const roles = {
    br_api: env.API_DB_PASSWORD,
    br_internal: env.INTERNAL_DB_PASSWORD,
    br_debezium: env.DEBEZIUM_DB_PASSWORD,
  };
  for (const [role, password] of Object.entries(roles))
    psql(
      `do $$ begin if exists (select 1 from pg_roles where rolname = '${role}') then execute format('alter role ${role} password %L', '${password}'); end if; end $$;`,
    );
}

function supabaseStatus() {
  const out = supabase(["status", "-o", "json"], { quiet: true });
  return JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
}

/** The values the apps need, written to two git-ignored files on every start. */
function writeEnvFiles(env) {
  const local = supabaseStatus();
  const header =
    "# Kept current by `npm run platform:up`. Local development only; never commit.\n# Add your own values (such as GROQ_API_KEY) below; they are kept.\n";
  const values = {
    supabaseUrl: local.API_URL,
    secretKey: local.SECRET_KEY,
    publishableKey: local.PUBLISHABLE_KEY,
    apiPassword: env.API_DB_PASSWORD,
    internalPassword: env.INTERNAL_DB_PASSWORD,
  };
  const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
  const backendFile = `${root}backend/.env.local`;
  const webFile = `${root}frontend/web/.env.local`;
  const webText = read(webFile);
  // the backend reuses the Groq key from the web file until it has its own
  const { GROQ_API_KEY, GROQ_MODEL } = parseEnv(webText);
  const fallback = Object.fromEntries(
    Object.entries({ GROQ_API_KEY, GROQ_MODEL }).filter(([, v]) => v),
  );
  writeFileSync(
    backendFile,
    mergeEnv(read(backendFile), backendEnv(values), header, fallback),
  );
  writeFileSync(webFile, mergeEnv(webText, webEnv(values), header));
}

const portOpen = (port) =>
  new Promise((done) => {
    const socket = connect({ port, host: "127.0.0.1", timeout: 1500 });
    const end = (ok) => (socket.destroy(), done(ok));
    socket.on("connect", () => end(true));
    socket.on("error", () => end(false));
    socket.on("timeout", () => end(false));
  });

const httpOk = async (url) => {
  try {
    return (
      (await fetch(url, { signal: AbortSignal.timeout(3000) })).status < 500
    );
  } catch {
    return false;
  }
};

function healthyContainer(name) {
  try {
    const state = execFileSync(
      "docker",
      [
        "inspect",
        "-f",
        "{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}",
        name,
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    )
      .toString()
      .trim();
    return state === "running" || state === "running healthy";
  } catch {
    return false;
  }
}

async function services() {
  const list = [
    [
      "Postgres",
      "postgresql://127.0.0.1:54322",
      () => healthyContainer("supabase_db_briefready"),
      "supabase_db_briefready",
    ],
    [
      "Auth and Storage",
      "http://127.0.0.1:54321",
      () => httpOk("http://127.0.0.1:54321/auth/v1/health"),
      "supabase_auth_briefready",
    ],
    [
      "Supabase Studio",
      "http://127.0.0.1:54323",
      () => httpOk("http://127.0.0.1:54323"),
      "supabase_studio_briefready",
    ],
    [
      "Mail inbox",
      "http://127.0.0.1:54324",
      () => httpOk("http://127.0.0.1:54324"),
      "supabase_inbucket_briefready",
    ],
    [
      "Redpanda",
      "localhost:19092",
      () => healthyContainer("br-redpanda"),
      "br-redpanda",
    ],
    [
      "Redpanda Console",
      "http://localhost:18080",
      () => httpOk("http://localhost:18080"),
      "br-console",
    ],
    [
      "Debezium",
      "http://localhost:18085/q/health",
      () => httpOk("http://localhost:18085/q/health"),
      "br-debezium",
    ],
    [
      "Temporal",
      "localhost:17233",
      () => healthyContainer("br-temporal"),
      "br-temporal",
    ],
    [
      "Temporal UI",
      "http://localhost:18233",
      () => httpOk("http://localhost:18233"),
      "br-temporal",
    ],
    [
      "Redis",
      "localhost:16379",
      () => healthyContainer("br-redis"),
      "br-redis",
    ],
    ...(observability
      ? [
          [
            "OTLP collector",
            "http://localhost:14318",
            () => portOpen(14318),
            "br-otel",
          ],
          [
            "Trace viewer",
            "http://localhost:16686",
            () => httpOk("http://localhost:16686"),
            "br-jaeger",
          ],
        ]
      : []),
  ];
  return Promise.all(
    list.map(async ([name, url, check, container]) => ({
      name,
      url,
      healthy: await check(),
      logs: `docker logs ${container}`,
    })),
  );
}

async function waitForAll() {
  let result = await services();
  for (let i = 0; i < 45 && failures(result).length; i++) {
    await new Promise((done) => setTimeout(done, 2000));
    result = await services();
  }
  return result;
}

function createTopics() {
  for (const { name, partitions, retentionMs } of topics()) {
    const args = ["exec", "br-redpanda", "rpk", "topic", "create", name];
    args.push("-p", String(partitions), "-c", `retention.ms=${retentionMs}`);
    const made = spawnSync("docker", args, { encoding: "utf8" });
    if (!topicExists(made))
      throw new Error(
        `Could not create topic ${name}: ${made.stdout}${made.stderr}`,
      );
  }
}

function setupTemporal() {
  const { namespace, searchAttributes } = JSON.parse(
    readFileSync(`${root}infra/temporal/setup.json`, "utf8"),
  );
  const temporal = (args) =>
    spawnSync("docker", ["exec", "br-temporal", "temporal", ...args], {
      encoding: "utf8",
    });
  if (
    temporal(["operator", "namespace", "describe", "--namespace", namespace])
      .status !== 0
  ) {
    const made = temporal([
      "operator",
      "namespace",
      "create",
      "--namespace",
      namespace,
    ]);
    if (made.status !== 0)
      throw new Error(`Temporal namespace: ${made.stderr}`);
  }
  for (const { name, type } of searchAttributes) {
    // a new namespace takes a few seconds to be known everywhere
    for (let attempt = 1; ; attempt++) {
      const made = temporal([
        "operator",
        "search-attribute",
        "create",
        "--namespace",
        namespace,
        "--name",
        name,
        "--type",
        type,
      ]);
      if (made.status === 0 || /already/i.test(made.stderr)) break;
      if (attempt >= 10)
        throw new Error(`Temporal search attribute ${name}: ${made.stderr}`);
      spawnSync("sleep", ["2"]);
    }
  }
}

async function up() {
  const env = secrets();
  supabase(["start", "-x", EXCLUDE], { quiet: true });
  supabase(["migration", "up", "--local"], { quiet: true });
  setPasswords(env);
  const profile = observability ? ["--profile", "observability"] : [];
  compose([...profile, "up", "-d", "--wait", "--quiet-pull"]);
  createTopics();
  setupTemporal();
  if (
    psql("select 1 from pg_publication where pubname = 'br_outbox'").trim() ===
    "1"
  ) {
    // recreated each time: `platform:down` removes the database's network, and a
    // kept container still points at it. Its offsets live in a volume.
    const relay = ["--profile", "relay", "up", "-d", "--quiet-pull"];
    compose([...relay, "--force-recreate", "debezium"]);
  }
  writeEnvFiles(env);
  report(await waitForAll());
}

function report(result) {
  console.log("\n" + table(result));
  const failed = failures(result);
  if (failed.length) {
    console.error("\n" + failed.join("\n"));
    process.exitCode = 1;
  }
}

function down() {
  secrets();
  compose(["--profile", "*", "stop"]);
  supabase(["stop"], { quiet: true });
  console.log("Stopped. Data is kept.");
}

async function reset() {
  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  const answer = await prompt.question(
    "This deletes every local database, topic and workflow. Type yes to continue: ",
  );
  prompt.close();
  if (answer.trim().toLowerCase() !== "yes")
    return console.log("Nothing was deleted.");
  secrets();
  compose(["--profile", "*", "down", "--volumes"]);
  supabase(["stop", "--no-backup"], { quiet: true });
  console.log("Deleted. Run `npm run platform:up` to start clean.");
}

// For a server where the containers already run: topics and the Temporal namespace only.
async function bootstrap() {
  createTopics();
  setupTemporal();
  console.log("Topics and the Temporal namespace are ready.");
}

const commands = {
  up,
  bootstrap,
  down,
  reset,
  status: async () => report(await services()),
};
const command = commands[process.argv[2]];
if (!command) {
  console.error("Use: up, bootstrap, down, reset or status");
  process.exit(2);
}
try {
  await command();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
