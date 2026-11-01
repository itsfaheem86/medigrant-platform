import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { reconcileLapsedSubscriptions } from './reconcile-lapsed';
import { StripeService } from './stripe.service';

const HOUR_MS = 60 * 60 * 1000;

// Runs the lapsed-subscription check (see reconcile-lapsed.ts) a minute after start, then every hour.
@Injectable()
export class SubscriptionExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('SubscriptionExpiry');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripeService,
  ) {}

  onModuleInit(): void {
    this.schedule(60 * 1000);
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  // unref, so the timer never keeps the process alive on shutdown.
  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => void this.run(), delayMs);
    this.timer.unref();
  }

  private async run(): Promise<void> {
    try {
      const fixed = await reconcileLapsedSubscriptions(this.prisma, () => this.stripe.assertConfigured());
      if (fixed > 0) this.logger.log(`Reconciled ${fixed} lapsed subscription(s) with Stripe`);
    } catch (err) {
      this.logger.warn(`Lapsed subscription check skipped: ${String(err)}`);
    } finally {
      this.schedule(HOUR_MS);
    }
  }
}
