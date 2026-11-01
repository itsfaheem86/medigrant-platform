import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Layout, renderHtml, renderText } from './templates';

// Sends email through Amazon SES when EMAIL_TRANSPORT=ses. Any other value writes the email to the log instead,
// so local runs never send real mail by accident. A failed SES send throws, so the queue delivers the message again.
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private readonly from: string | undefined;
  private readonly client: SESv2Client | null;

  constructor(config: ConfigService) {
    if (config.get<string>('EMAIL_TRANSPORT') !== 'ses') {
      this.from = undefined;
      this.client = null;
      return;
    }
    this.from = config.getOrThrow<string>('SES_FROM_EMAIL');
    // Uses SES's own key pair when one is given, otherwise the AWS default credentials (an IAM role on EKS).
    const accessKeyId = config.get<string>('SES_ACCESS_KEY_ID');
    this.client = new SESv2Client({
      region: config.get<string>('SES_REGION') ?? 'us-east-1',
      credentials: accessKeyId
        ? { accessKeyId, secretAccessKey: config.getOrThrow<string>('SES_SECRET_ACCESS_KEY') }
        : undefined,
    });
  }

  async send(to: string, layout: Layout): Promise<void> {
    if (!this.client || !this.from) {
      this.logger.log(`Email written to log (EMAIL_TRANSPORT is not ses) to ${to}: ${layout.subject}\n${renderText(layout)}`);
      return;
    }
    await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: this.from,
        Destination: { ToAddresses: [to] },
        Content: {
          Simple: {
            Subject: { Data: layout.subject, Charset: 'UTF-8' },
            Body: {
              Html: { Data: renderHtml(layout), Charset: 'UTF-8' },
              Text: { Data: renderText(layout), Charset: 'UTF-8' },
            },
          },
        },
      }),
    );
    this.logger.log(`Email sent to ${to}: ${layout.subject}`);
  }
}
