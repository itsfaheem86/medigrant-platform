import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const BATCH_SIZE = 20;
// A claimed row is hidden from other replicas for this long. If this replica dies mid-batch, the rows come back.
const LEASE_SECONDS = 60;
const IDLE_MS = 2000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Some AWS SDK errors have an empty message, so include the error's name and its cause as well.
const messageOf = (err: unknown): string => {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause instanceof Error ? ` (${err.cause.name}: ${err.cause.message})` : '';
  return `${err.name}: ${err.message}${cause}`;
};

type DueRow = { id: string; type: string; to: string; data: Prisma.JsonValue };

// Publishes outbox rows to the notification queue. Every API replica runs it. The claim uses SKIP LOCKED, so two
// replicas never take the same row. A row can be published more than once (for example, if marking it sent fails);
// the notifications service skips an id it has already sent, so that is harmless.
@Injectable()
export class EmailRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('EmailRelay');
  private readonly sqs: SQSClient;
  private readonly queueUrl: string | undefined;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.queueUrl = config.get<string>('SQS_QUEUE_URL') || undefined;
    const endpoint = config.get<string>('SQS_ENDPOINT') || undefined;
    this.sqs = new SQSClient({
      region: config.get<string>('SQS_REGION') ?? 'ap-southeast-2',
      // Set in local development (ElasticMQ). Unset in AWS, where the SDK uses the real SQS endpoint.
      endpoint,
      // ElasticMQ does not check credentials, so local runs need no AWS login.
      credentials: endpoint ? { accessKeyId: 'local', secretAccessKey: 'local' } : undefined,
    });
  }

  onApplicationBootstrap() {
    if (!this.queueUrl) {
      this.logger.warn('SQS_QUEUE_URL is not set. Emails stay in the outbox until it is.');
      return;
    }
    this.running = true;
    void this.loop();
  }

  onApplicationShutdown() {
    this.running = false;
    this.sqs.destroy();
  }

  private async loop(): Promise<void> {
    while (this.running) {
      let rows: DueRow[] = [];
      try {
        rows = await this.claim(BATCH_SIZE);
      } catch (err) {
        this.logger.error(`Claim failed: ${messageOf(err)}`);
      }
      for (const row of rows) {
        await this.publish(row);
      }
      if (rows.length === 0) await sleep(IDLE_MS);
    }
  }

  // Takes a short lease on the rows that are due, so other replicas skip them while this one publishes.
  private claim(limit: number): Promise<DueRow[]> {
    return this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.$queryRaw<DueRow[]>`
        UPDATE "EmailOutbox"
        SET "nextAttemptAt" = now() + make_interval(secs => ${LEASE_SECONDS})
        WHERE id IN (
          SELECT id FROM "EmailOutbox"
          WHERE status = 'pending' AND "nextAttemptAt" <= now()
          ORDER BY "createdAt"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id, type, "to", data`,
    );
  }

  private async publish(row: DueRow): Promise<void> {
    try {
      await this.sqs.send(
        new SendMessageCommand({
          QueueUrl: this.queueUrl,
          MessageBody: JSON.stringify({ id: row.id, type: row.type, to: row.to, data: row.data }),
        }),
      );
    } catch (err) {
      this.logger.error(`Publish of ${row.type} ${row.id} failed: ${messageOf(err)}`);
      // Exponential backoff: 1 minute, then 2, 4, ... capped at one hour.
      await this.prisma
        .withTenant({ role: 'owner' }, (tx) =>
          tx.$executeRaw`
            UPDATE "EmailOutbox"
            SET attempts = attempts + 1,
                "lastError" = ${messageOf(err).slice(0, 500)},
                "nextAttemptAt" = now() + make_interval(secs => LEAST(60 * power(2, attempts), 3600))
            WHERE id = ${row.id}`,
        )
        .catch((markErr) => this.logger.error(`Could not record failure of ${row.id}: ${messageOf(markErr)}`));
      return;
    }

    // The message is on the queue. Drop the body, which can hold a password reset link, and mark the row sent.
    await this.prisma
      .withTenant({ role: 'owner' }, (tx) =>
        tx.emailOutbox.update({
          where: { id: row.id },
          data: { status: 'sent', sentAt: new Date(), lastError: null, data: Prisma.DbNull },
        }),
      )
      .catch((markErr) => this.logger.error(`Could not mark ${row.id} sent: ${messageOf(markErr)}`));
  }
}
