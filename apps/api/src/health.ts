import type { Db } from "@briefready/db";
import { Connection } from "@temporalio/client";
import { Kafka, logLevel } from "kafkajs";
import { sql } from "kysely";

export function healthChecks(
  db: Db,
  kafkaBrokers: string[],
  temporalAddress: string,
) {
  const admin = new Kafka({
    clientId: "briefready-api",
    brokers: kafkaBrokers,
    logLevel: logLevel.NOTHING,
    retry: { retries: 1 },
  }).admin();
  return {
    database: () => sql`select 1`.execute(db),
    events: async () => {
      await admin.connect();
      await admin.listTopics();
    },
    temporal: async () => {
      const connection = await Connection.connect({
        address: temporalAddress,
        connectTimeout: 2000,
      });
      await connection.close();
    },
  };
}
