import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { StripeWebhookController } from './stripe-webhook.controller';
import { MailerService } from '../mail/mailer.service';
import { StripeService } from './stripe.service';
import { SubscriptionExpiryService } from './subscription-expiry.service';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions })],
  controllers: [BillingController, StripeWebhookController],
  providers: [BillingService, StripeService, MailerService, SubscriptionExpiryService],
  exports: [BillingService, StripeService],
})
export class BillingModule {}
