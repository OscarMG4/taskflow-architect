import { type ChannelModel, type ConfirmChannel, connect } from 'amqplib';
import type { Config } from '../../config.js';
import type { OutboxEvent } from '../postgres/outbox.js';
import type { EventPublisher } from '../postgres/outbox-relay.js';

const EXCHANGE = 'taskflow.events';
const CONFIRM_TIMEOUT_MS = 10_000;

type RabbitConfig = Pick<
  Config,
  'RABBITMQ_HOST' | 'RABBITMQ_PORT' | 'RABBITMQ_USER' | 'RABBITMQ_PASSWORD' | 'RABBITMQ_TLS'
>;

export class RabbitEventPublisher implements EventPublisher {
  private connection: ChannelModel | undefined;
  private channel: ConfirmChannel | undefined;

  constructor(private readonly config: RabbitConfig) {}

  async publish(events: readonly OutboxEvent[]): Promise<void> {
    try {
      await this.publishConfirmed(this.channel ?? (await this.open()), events);
    } catch (error) {
      await this.close();
      throw error;
    }
  }

  async close(): Promise<void> {
    const connection = this.connection;
    this.connection = undefined;
    this.channel = undefined;
    await connection?.close().catch(() => {});
  }

  private async open(): Promise<ConfirmChannel> {
    const connection = await connect(
      {
        protocol: this.config.RABBITMQ_TLS ? 'amqps' : 'amqp',
        hostname: this.config.RABBITMQ_HOST,
        port: this.config.RABBITMQ_PORT,
        username: this.config.RABBITMQ_USER,
        password: this.config.RABBITMQ_PASSWORD,
        heartbeat: 10,
      },
      { timeout: 5000 },
    );
    connection.on('error', (error) => console.error(`RabbitMQ connection: ${error.message}`));
    connection.on('close', () => {
      if (this.connection === connection) {
        this.connection = undefined;
        this.channel = undefined;
      }
    });
    this.connection = connection;

    const channel = await connection.createConfirmChannel();
    channel.on('error', (error) => console.error(`RabbitMQ channel: ${error.message}`));
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    this.channel = channel;
    return channel;
  }

  private async publishConfirmed(
    channel: ConfirmChannel,
    events: readonly OutboxEvent[],
  ): Promise<void> {
    let unroutable = 0;
    const onReturn = () => {
      unroutable += 1;
    };
    const timeout = Promise.withResolvers<never>();
    const timer = setTimeout(
      () => timeout.reject(new Error('RabbitMQ did not confirm in time')),
      CONFIRM_TIMEOUT_MS,
    );

    channel.on('return', onReturn);
    try {
      for (const event of events) {
        channel.publish(EXCHANGE, event.type, Buffer.from(JSON.stringify(event)), {
          mandatory: true,
          persistent: true,
          contentType: 'application/json',
          messageId: event.id,
          type: event.type,
        });
      }
      await Promise.race([channel.waitForConfirms(), timeout.promise]);
    } finally {
      clearTimeout(timer);
      channel.off('return', onReturn);
    }
    if (unroutable > 0) throw new Error(`No queue is bound yet for ${unroutable} event(s)`);
  }
}
