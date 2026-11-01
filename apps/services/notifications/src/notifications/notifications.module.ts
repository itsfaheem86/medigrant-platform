import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { QueueConsumer } from '../queue/queue.consumer';
import { MailService } from './mail.service';
import { NotificationsService } from './notifications.service';

@Module({
  providers: [PrismaService, MailService, NotificationsService, QueueConsumer],
})
export class NotificationsModule {}
