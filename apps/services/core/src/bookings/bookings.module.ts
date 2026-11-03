import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { PatientsModule } from '../patients/patients.module';
import { SlotsModule } from '../slots/slots.module';
import { BookingPaymentsService } from './booking-payments.service';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { VideoModule } from '../video/video.module';

@Module({
  imports: [SlotsModule, PatientsModule, VideoModule, JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions })],
  controllers: [BookingsController],
  providers: [BookingsService, BookingPaymentsService],
  exports: [BookingsService, BookingPaymentsService],
})
export class BookingsModule {}
