import { DeleteMessageCommand, Message, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InvalidMessageError, NotificationsService } from '../notifications/notifications.service';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Reads the notification queue. A message is deleted only after it was handled, so a crash or a failed send leaves
// it on the queue to be tried again. After repeated failures SQS moves it to the dead-letter queue.
@Injectable()
export class QueueConsumer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Queue');
  private readonly sqs: SQSClient;
  private readonly queueUrl: string;
  private running = false;

  constructor(
    config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {
    this.queueUrl = config.getOrThrow<string>('SQS_QUEUE_URL');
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
    this.running = true;
    this.logger.log(`Reading ${this.queueUrl}`);
    void this.loop();
  }

  onApplicationShutdown() {
    this.running = false;
    this.sqs.destroy();
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        const res = await this.sqs.send(
          new ReceiveMessageCommand({
            QueueUrl: this.queueUrl,
            MaxNumberOfMessages: 10,
            WaitTimeSeconds: 20,
            VisibilityTimeout: 60,
          }),
        );
        for (const message of res.Messages ?? []) {
          await this.handle(message);
        }
      } catch (err) {
        if (!this.running) return;
        this.logger.error(`Receive failed: ${err instanceof Error ? err.message : String(err)}`);
        await sleep(5000);
      }
    }
  }

  private async handle(message: Message): Promise<void> {
    try {
      await this.notifications.handle(message.Body ?? '');
    } catch (err) {
      if (!(err instanceof InvalidMessageError)) {
        // Leave it on the queue. It comes back after the visibility timeout and is tried again.
        return;
      }
      this.logger.error(`Dropped an invalid message: ${err.message}`);
    }
    if (message.ReceiptHandle) {
      await this.sqs.send(new DeleteMessageCommand({ QueueUrl: this.queueUrl, ReceiptHandle: message.ReceiptHandle }));
    }
  }
}
