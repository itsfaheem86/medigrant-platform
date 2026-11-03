import { DeleteMessageCommand, Message, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BookingPaymentsService } from '../bookings/booking-payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { applyBillingMessage, BillingMessage, MalformedBillingMessage, parseBillingMessage } from './billing-sync';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

// Reads the billing queue that the payments service publishes to. A message is deleted only after it was applied or
// skipped, so a failure leaves it on the queue to be tried again. A malformed message can never succeed, so it is dropped.
@Injectable()
export class BillingSyncConsumer implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('BillingSync');
  private readonly sqs: SQSClient;
  private readonly queueUrl: string | undefined;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookingPayments: BookingPaymentsService,
    config: ConfigService,
  ) {
    this.queueUrl = config.get<string>('BILLING_QUEUE_URL') || undefined;
    const endpoint = config.get<string>('SQS_ENDPOINT') || undefined;
    this.sqs = new SQSClient({
      region: config.get<string>('SQS_REGION') ?? 'ap-southeast-2',
      endpoint,
      // ElasticMQ does not check credentials, so local runs need no AWS login.
      credentials: endpoint ? { accessKeyId: 'local', secretAccessKey: 'local' } : undefined,
    });
  }

  onApplicationBootstrap() {
    if (!this.queueUrl) {
      this.logger.warn('BILLING_QUEUE_URL is not set. Billing changes from the payments service are not being applied here.');
      return;
    }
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
        this.logger.error(`Receive failed: ${messageOf(err)}`);
        await sleep(5000);
      }
    }
  }

  private async handle(message: Message): Promise<void> {
    try {
      await this.apply(parseBillingMessage(message.Body ?? ''));
    } catch (err) {
      if (err instanceof MalformedBillingMessage) {
        this.logger.error(`Dropped a malformed billing message: ${err.message}`);
      } else {
        // Left on the queue. It comes back after the visibility timeout. Usually the hospital's row is not here yet.
        this.logger.warn(`Billing message not applied yet, will retry: ${messageOf(err)}`);
        return;
      }
    }
    if (message.ReceiptHandle) {
      await this.sqs.send(new DeleteMessageCommand({ QueueUrl: this.queueUrl, ReceiptHandle: message.ReceiptHandle }));
    }
  }

  private apply(message: BillingMessage): Promise<string> {
    switch (message.type) {
      case 'subscription.updated':
        return applyBillingMessage(this.prisma, message);
      case 'booking.paid':
        return this.bookingPayments.applyPaid(message);
      case 'booking.refunded':
        return this.bookingPayments.applyRefunded(message);
      case 'hospital.card_payments':
        return this.bookingPayments.applyCardPayments(message);
    }
  }
}
