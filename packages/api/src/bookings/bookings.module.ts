import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module';
import { SlotsModule } from '../slots/slots.module';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';
import { MailerService } from '../mail/mailer.service';
import { VideoModule } from '../video/video.module';

@Module({
  imports: [SlotsModule, PatientsModule, VideoModule],
  controllers: [BookingsController],
  providers: [BookingsService, MailerService],
  exports: [BookingsService],
})
export class BookingsModule {}
