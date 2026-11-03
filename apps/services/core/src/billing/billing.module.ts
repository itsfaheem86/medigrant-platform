import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { BookingsModule } from '../bookings/bookings.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { BillingSyncConsumer } from './billing-sync.consumer';

// The plan copy. Payments and Stripe live in the payments service.
@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions }), PrismaModule, BookingsModule],
  controllers: [BillingController],
  providers: [BillingService, BillingSyncConsumer],
  exports: [BillingService],
})
export class BillingModule {}
