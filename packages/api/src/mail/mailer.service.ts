import { Injectable, Logger } from '@nestjs/common';

// Sends account email. No mail provider is connected yet, so the message is written to the API log.
// Replace the body with SES or SMTP when one is set up. The callers do not change.
@Injectable()
export class MailerService {
  private readonly logger = new Logger('Mail');

  async sendPasswordReset(to: string, link: string): Promise<void> {
    this.logger.warn(`Password reset for ${to}: ${link}`);
  }
}
