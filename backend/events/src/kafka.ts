import { Kafka, logLevel, type Producer } from "kafkajs";
import type { OutgoingKafkaMessage } from "./envelope";

export type KafkaConfig = {
  brokers: string[];
  clientId?: string;
};

export function createKafka({
  brokers,
  clientId = "briefready-events",
}: KafkaConfig): Kafka {
  return new Kafka({
    clientId,
    brokers,
    logLevel: logLevel.WARN,
  });
}

export async function publishMessage(
  producer: Producer,
  message: Pick<OutgoingKafkaMessage, "topic" | "key" | "value"> & {
    headers?: Record<string, string>;
  },
) {
  await producer.send({
    topic: message.topic,
    messages: [
      {
        key: message.key,
        value: message.value,
        headers: message.headers,
      },
    ],
  });
}
