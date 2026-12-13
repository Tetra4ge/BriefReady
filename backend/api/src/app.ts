import type { AuthUser } from "@briefready/auth";
import { traceContext, startSpan } from "@briefready/observability";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyRequest } from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { logOptions } from "@briefready/observability";
import type { Redis } from "ioredis";
import {
  type CallTicketRecord,
  QuestionSet,
  SignBrief,
  RealtimeTicketRecord,
} from "@briefready/contracts/v2";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { BODY_LIMIT, type Limits } from "./config";
import { inWorkspace, type Request, type Services } from "./context";
import { AppError, fail, STATUS } from "./errors";
import { rateLimiter } from "./rate-limit";
import { ROUTES } from "./routes";
import * as agreementsService from "./services/agreements";
import { createStatus } from "./services/status";
import * as portalService from "./services/portal";

export type AppDeps = Services & {
  redis: Redis;
  verify: (token: string) => Promise<AuthUser>;
  /** Readiness checks by name; each throws when its dependency is unreachable. */
  health: Record<string, () => Promise<unknown>>;
  webOrigins: string[];
  limits: Limits;
  rateKeyPrefix?: string;
  logger?: boolean;
  /** Where log lines go; tests read them here. */
  logStream?: { write(line: string): void };
  trustProxy?: boolean;
  /** Serve the OpenAPI page at /docs (development only). */
  docs?: boolean;
  /** Shared secret for internal service-to-service routes. */
  internalSecret?: string;
};

declare module "fastify" {
  interface FastifyRequest {
    trace: { traceId: string; traceParent: string };
    user: AuthUser | null;
    endSpan: ((failed?: boolean) => void) | null;
  }
}

/** The role needed before an extra rate limit may be counted. */
const LIMITED_ROLE = "editor";

const isoDates = (value: unknown): unknown =>
  value instanceof Date
    ? value.toISOString()
    : Array.isArray(value)
      ? value.map(isoDates)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, isoDates(v)]),
          )
        : value;

/** Maps anything thrown to the envelope; unknown causes become INTERNAL. */
function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (hasZodFastifySchemaValidationErrors(error))
    return new AppError("VALIDATION_FAILED", "The request is not valid.", {
      details: error.validation.map((v) => ({
        field: v.instancePath.slice(1).replaceAll("/", "."),
        message: v.message,
      })),
    });
  const { code, statusCode, message } = (error ?? {}) as {
    code?: string;
    statusCode?: number;
    message?: string;
  };
  if (statusCode === 413)
    return new AppError("PAYLOAD_TOO_LARGE", "The request is too large.");
  if (code === "23505") return new AppError("CONFLICT", "That already exists.");
  if (code === "23514" && message?.includes("at least one owner"))
    return new AppError("CONFLICT", "A workspace needs at least one owner.");
  if (code?.startsWith("FST_") && statusCode && statusCode < 500)
    return new AppError("VALIDATION_FAILED", "The request is not valid.");
  return new AppError("INTERNAL", "Something went wrong on our side.");
}

export async function buildApp(deps: AppDeps) {
  const app = Fastify({
    logger:
      deps.logger === false
        ? false
        : {
            ...logOptions(),
            ...(deps.logStream ? { stream: deps.logStream } : {}),
          },
    bodyLimit: BODY_LIMIT,
    trustProxy: deps.trustProxy ?? false,
    genReqId: (raw) => {
      const given = raw.headers["x-request-id"];
      return typeof given === "string" && /^[\w-]{8,64}$/.test(given)
        ? given
        : randomUUID();
    },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // routes declared below get their body, params and reply types from their Zod schemas
  const route = app.withTypeProvider<ZodTypeProvider>();
  const limit = rateLimiter(deps.redis, deps.rateKeyPrefix ?? "br:rate:");

  app.decorateRequest("trace", null as never);
  app.decorateRequest("user", null);
  app.decorateRequest("endSpan", null);

  await app.register(helmet, {
    // the docs page needs inline script; it is only served in development
    contentSecurityPolicy: deps.docs ? false : undefined,
    crossOriginResourcePolicy: { policy: "same-site" },
  });
  await app.register(cors, {
    origin: deps.webOrigins,
    methods: ["GET", "POST", "PATCH", "DELETE"],
    exposedHeaders: ["retry-after", "x-request-id"],
  });
  await app.register(swagger, {
    openapi: {
      info: { title: "BriefReady API", version: "2.0.0" },
      components: {
        securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      },
    },
    transform: jsonSchemaTransform,
  });
  if (deps.docs) await app.register(swaggerUi, { routePrefix: "/docs" });

  app.addHook("onRequest", async (request, reply) => {
    request.trace = traceContext(request.headers["traceparent"]);
    request.endSpan = startSpan(
      `${request.method} ${request.routeOptions.url ?? "unknown"}`,
    );
    reply.header("x-request-id", request.id);
  });
  app.addHook("onResponse", async (request, reply) => {
    request.endSpan?.(reply.statusCode >= 500);
  });
  app.addHook("preSerialization", async (_request, _reply, payload) =>
    isoDates(payload),
  );

  const send = (
    request: FastifyRequest,
    reply: import("fastify").FastifyReply,
    error: AppError,
  ) => {
    if (error.extra.retryAfterSeconds)
      reply.header("retry-after", error.extra.retryAfterSeconds);
    return reply
      .status(STATUS[error.code])
      .serializer(JSON.stringify)
      .send({
        error: {
          code: error.code,
          message: error.message,
          ...error.extra,
          traceId: request.trace?.traceId,
        },
      });
  };
  app.setErrorHandler((cause, request, reply) => {
    const error = toAppError(cause);
    if (error.code === "INTERNAL") {
      const { name, code, stack } = cause as Error & { code?: string };
      // no message or detail: database errors can quote client content
      request.log.error(
        {
          traceId: request.trace?.traceId,
          name,
          code,
          stack: stack?.split("\n").filter((l) => l.startsWith("    at ")),
        },
        "request failed",
      );
    }
    return send(request, reply, error);
  });
  app.setNotFoundHandler((request, reply) =>
    send(request, reply, new AppError("NOT_FOUND", "Not found")),
  );

  const perIp = async (request: FastifyRequest) =>
    limit(`ip:${request.ip}`, deps.limits.ip);
  const authenticate = async (request: FastifyRequest) => {
    const [scheme, token] = (request.headers.authorization ?? "").split(" ");
    const user =
      scheme === "Bearer" && token
        ? await deps.verify(token).catch(() => null)
        : null;
    if (!user) fail("UNAUTHENTICATED", "Sign in to continue.");
    request.user = user;
    await limit(`user:${user!.userId}`, deps.limits.user);
  };
  const authenticateInternal = async (request: FastifyRequest) => {
    const expected = deps.internalSecret ?? "";
    const given = String(request.headers["x-internal-secret"] ?? "");
    const ok =
      expected.length > 0 &&
      given.length === expected.length &&
      timingSafeEqual(Buffer.from(given), Buffer.from(expected));
    if (!ok) fail("UNAUTHENTICATED", "Valid internal secret required.");
    request.user = {
      userId: "00000000-0000-0000-0000-000000000000",
      email: null,
    };
  };

  const issueCallTicket = async (record: CallTicketRecord) => {
    const ttlSeconds = 120;
    const ticket = randomBytes(32).toString("base64url");
    await deps.redis.set(
      `rt:call-ticket:${ticket}`,
      JSON.stringify(record),
      "EX",
      ttlSeconds,
    );
    return { ticket, expiresInSeconds: ttlSeconds };
  };

  for (const route of ROUTES) {
    const names = [...route.url.matchAll(/:(\w+)/g)].map((m) => m[1]!);
    app.route({
      method: route.method,
      url: route.url,
      bodyLimit: route.bodyLimit ?? BODY_LIMIT,
      schema: {
        ...(route.internal ? { hide: true } : { security: [{ bearer: [] }] }),
        ...(names.length && {
          params: z.object(
            Object.fromEntries(
              names.map((n) => [
                n,
                n === "number" || n === "other"
                  ? z.coerce.number().int().positive()
                  : z.uuid(),
              ]),
            ),
          ),
        }),
        ...(route.query && { querystring: route.query }),
        ...(route.body && { body: route.body }),
        ...(route.response && {
          response: { [route.status ?? 200]: route.response },
        }),
      },
      onRequest: route.internal
        ? [authenticateInternal]
        : [perIp, authenticate],
      handler: async (request, reply) => {
        const context: Request = {
          db: deps.db,
          storage: deps.storage,
          publishEvent: deps.publishEvent,
          webOrigin: deps.webOrigins[0] ?? "http://localhost:3000",
          gateway: deps.gateway,
          issueCallTicket,
          user: request.user!,
          params: (request.params ?? {}) as Record<string, string>,
          query: (request.query ?? {}) as Record<string, string | undefined>,
          cause: {
            actor: { kind: "user", id: request.user!.userId },
            traceParent: request.trace.traceParent,
          },
        };
        if (route.limit) {
          // strangers must not be able to use up a workspace's allowance
          await inWorkspace(context, LIMITED_ROLE, async () => {});
          const owner =
            route.limit === "sources"
              ? context.params["workspaceId"]!
              : context.user.userId;
          await limit(`${route.limit}:${owner}`, deps.limits[route.limit]);
        }
        const result = await route.handler(context, request.body as never);
        reply.status(route.status ?? 200);
        return route.status === 204 ? reply.send() : result;
      },
    });
  }

  route.post(
    "/v1/realtime/ticket",
    {
      schema: {
        security: [{ bearer: [] }],
        body: z.strictObject({ workspaceId: z.uuid().optional() }).optional(),
        response: {
          201: z.strictObject({
            ticket: z.string(),
            expiresInSeconds: z.int().positive(),
          }),
        },
      },
      onRequest: [perIp, authenticate],
    },
    async (request, reply) => {
      const ttlSeconds = 60;
      const ticket = randomBytes(32).toString("base64url");
      const record = RealtimeTicketRecord.parse({
        userId: request.user!.userId,
        ...(request.body?.workspaceId
          ? { workspaceId: request.body.workspaceId }
          : {}),
        issuedAt: new Date().toISOString(),
      });
      await deps.redis.set(
        `rt:ticket:${ticket}`,
        JSON.stringify(record),
        "EX",
        ttlSeconds,
      );
      reply.status(201);
      return { ticket, expiresInSeconds: ttlSeconds };
    },
  );

  const portalTokenLimit = { max: 30, windowSeconds: 600 };
  const webOrigin = deps.webOrigins[0] ?? "http://localhost:3000";

  const makeContext = (request: FastifyRequest): Request => ({
    db: deps.db,
    storage: deps.storage,
    publishEvent: deps.publishEvent,
    webOrigin,
    user: request.user!,
    params: (request.params ?? {}) as Record<string, string>,
    query: (request.query ?? {}) as Record<string, string | undefined>,
    cause: {
      actor: { kind: "user", id: request.user!.userId },
      traceParent: request.trace.traceParent,
    },
  });

  route.post(
    "/v1/workspaces/:workspaceId/projects/:projectId/portal-links",
    {
      schema: {
        security: [{ bearer: [] }],
        params: z.object({ workspaceId: z.uuid(), projectId: z.uuid() }),
        body: QuestionSet,
      },
      onRequest: [perIp, authenticate],
    },
    async (request, reply) => {
      const result = await portalService.createPortalLink(
        makeContext(request),
        request.body,
        webOrigin,
      );
      reply.status(201);
      return result;
    },
  );

  route.post(
    "/v1/workspaces/:workspaceId/projects/:projectId/portal-links/:linkId/revoke",
    {
      schema: {
        security: [{ bearer: [] }],
        params: z.object({
          workspaceId: z.uuid(),
          projectId: z.uuid(),
          linkId: z.uuid(),
        }),
      },
      onRequest: [perIp, authenticate],
    },
    async (request) => portalService.revokePortalLink(makeContext(request)),
  );

  route.post(
    "/v1/workspaces/:workspaceId/projects/:projectId/portal-links/:linkId/regenerate",
    {
      schema: {
        security: [{ bearer: [] }],
        params: z.object({
          workspaceId: z.uuid(),
          projectId: z.uuid(),
          linkId: z.uuid(),
        }),
      },
      onRequest: [perIp, authenticate],
    },
    async (request, reply) => {
      const result = await portalService.regeneratePortalLink(
        makeContext(request),
        webOrigin,
      );
      reply.status(201);
      return result;
    },
  );

  route.get(
    "/v1/portal/:token",
    {
      schema: {
        hide: true,
        params: z.object({ token: z.string().min(16).max(128) }),
      },
      onRequest: [perIp],
    },
    async (request) => {
      const { token } = request.params;
      await limit(`portal:${token}`, portalTokenLimit);
      return portalService.getPublicPortal(deps.db, token);
    },
  );

  route.post(
    "/v1/portal/:token/submit",
    {
      schema: {
        hide: true,
        params: z.object({ token: z.string().min(16).max(128) }),
        body: z.strictObject({
          answers: z
            .array(
              z.strictObject({
                questionId: z.uuid(),
                text: z.string().max(2000),
              }),
            )
            .min(1)
            .max(50),
        }),
      },
      onRequest: [perIp],
    },
    async (request) => {
      const { token } = request.params;
      await limit(`portal:${token}`, portalTokenLimit);
      return portalService.submitPublicPortal(
        deps.db,
        token,
        request.body.answers,
      );
    },
  );

  route.get(
    "/v1/portal/:token/brief",
    {
      schema: {
        hide: true,
        params: z.object({ token: z.string().min(16).max(128) }),
      },
      onRequest: [perIp],
    },
    async (request) => {
      const { token } = request.params;
      await limit(`portal:${token}`, portalTokenLimit);
      return agreementsService.getPublicBrief(deps.db, token);
    },
  );

  route.post(
    "/v1/portal/:token/sign",
    {
      schema: {
        hide: true,
        params: z.object({ token: z.string().min(16).max(128) }),
        body: SignBrief,
      },
      onRequest: [perIp],
    },
    async (request) => {
      const { token } = request.params;
      await limit(`portal:${token}`, portalTokenLimit);
      return agreementsService.signPublicBrief(deps.db, token, request.body);
    },
  );

  const status = createStatus(
    deps.db,
    deps.health,
    process.env["APP_VERSION"] ?? "development",
    process.env["EVENT_RELAY"] ?? "polling",
  );
  app.get(
    "/v1/status",
    { schema: { hide: true }, onRequest: [perIp] },
    async () => status(),
  );

  app.get("/health/live", { schema: { hide: true } }, async () => ({
    status: "ok",
  }));
  app.get("/health/ready", { schema: { hide: true } }, async (_req, reply) => {
    const checks = Object.fromEntries(
      await Promise.all(
        Object.entries(deps.health).map(async ([name, check]) => {
          let timer: NodeJS.Timeout | undefined;
          try {
            await Promise.race([
              check(),
              new Promise((_, reject) => {
                timer = setTimeout(reject, 3000);
              }),
            ]);
            return [name, "ok"];
          } catch {
            return [name, "failed"];
          } finally {
            clearTimeout(timer);
          }
        }),
      ),
    );
    const ready = Object.values(checks).every((c) => c === "ok");
    reply.status(ready ? 200 : 503);
    return { status: ready ? "ready" : "unready", checks };
  });

  return app;
}
