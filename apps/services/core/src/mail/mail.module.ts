import { Global, Module } from '@nestjs/common';
import { EmailRelay } from './email-relay.service';
import { MailerService } from './mailer.service';

// Global, so any service can queue an email inside its own transaction. The relay runs once per API process.
@Global()
@Module({
  providers: [MailerService, EmailRelay],
  exports: [MailerService],
})
export class MailModule {}
