import { SendMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

const BATCH_SIZE = 20;
const LEASE_SECONDS = 60;
const IDLE_MS = 2000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

type DueRow = { id: string; body: unknown };

// Publishes access changes to the access queue, which the payments service reads. Same rules as the email relay: rows are
// claimed with SKIP LOCKED so replicas never take the same one, a repeat is harmless (the payments service keeps the latest
// moment, so a repeated revocation changes nothing), and failures back off.
@Injectable()
export class AccessRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('AccessRelay');
  private readonly sqs: SQSClient;
  private readonly queueUrl: string | undefined;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.queueUrl = config.get<string>('ACCESS_QUEUE_URL') || undefined;
    const endpoint = config.get<string>('SQS_ENDPOINT') || undefined;
    this.sqs = new SQSClient({
      region: config.get<string>('SQS_REGION') ?? 'ap-southeast-2',
      endpoint,
      credentials: endpoint ? { accessKeyId: 'local', secretAccessKey: 'local' } : undefined,
    });
  }

  onApplicationBootstrap() {
    if (!this.queueUrl) {
      this.logger.warn('ACCESS_QUEUE_URL is not set. Access changes stay in the outbox until it is.');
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

  private claim(limit: number): Promise<DueRow[]> {
    return this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.$queryRaw<DueRow[]>`
        UPDATE "AccessOutbox"
        SET "nextAttemptAt" = now() + make_interval(secs => ${LEASE_SECONDS})
        WHERE id IN (
          SELECT id FROM "AccessOutbox"
          WHERE status = 'pending' AND "nextAttemptAt" <= now()
          ORDER BY "createdAt"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        RETURNING id, body`,
    );
  }

  private async publish(row: DueRow): Promise<void> {
    try {
      await this.sqs.send(new SendMessageCommand({ QueueUrl: this.queueUrl, MessageBody: JSON.stringify(row.body) }));
    } catch (err) {
      this.logger.error(`Publish of access change ${row.id} failed: ${messageOf(err)}`);
      await this.prisma
        .withTenant({ role: 'owner' }, (tx) =>
          tx.$executeRaw`
            UPDATE "AccessOutbox"
            SET attempts = attempts + 1,
                "lastError" = ${messageOf(err).slice(0, 500)},
                "nextAttemptAt" = now() + make_interval(secs => LEAST(60 * power(2, attempts), 3600))
            WHERE id = ${row.id}`,
        )
        .catch((markErr) => this.logger.error(`Could not record failure of ${row.id}: ${messageOf(markErr)}`));
      return;
    }
    await this.prisma
      .withTenant({ role: 'owner' }, (tx) =>
        tx.$executeRaw`UPDATE "AccessOutbox" SET status = 'sent', "sentAt" = now(), "lastError" = NULL WHERE id = ${row.id}`,
      )
      .catch((markErr) => this.logger.error(`Could not mark ${row.id} sent: ${messageOf(markErr)}`));
  }
}
