import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/bookings.module';
import { SlotsModule } from '../slots/slots.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [SlotsModule, BookingsModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}
