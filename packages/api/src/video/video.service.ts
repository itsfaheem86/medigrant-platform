import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'crypto';
import { RtcRole, RtcTokenBuilder } from 'agora-token';

// How long a call token is valid. A visit is about half an hour, so two hours leaves room for a late start.
const TOKEN_SECONDS = 2 * 60 * 60;

// Issues Agora tokens for in-app video visits. The App Certificate stays on the server; the browser gets only a
// short-lived token for one channel. Without the keys, calls are reported as not configured.
@Injectable()
export class VideoService {
  private readonly appId: string | undefined;
  private readonly certificate: string | undefined;

  constructor(config: ConfigService) {
    this.appId = config.get<string>('AGORA_APP_ID');
    this.certificate = config.get<string>('AGORA_APP_CERTIFICATE');
  }

  // Everything the browser needs to join one channel: the App ID, the channel, a uid, and a token for that uid.
  session(channel: string) {
    if (!this.appId || !this.certificate) {
      throw new ServiceUnavailableException('Video calls are not configured yet');
    }
    const uid = randomInt(1, 2_000_000_000);
    const expires = Math.floor(Date.now() / 1000) + TOKEN_SECONDS;
    // The token and the privilege both expire at the same time.
    const token = RtcTokenBuilder.buildTokenWithUid(this.appId, this.certificate, channel, uid, RtcRole.PUBLISHER, expires, expires);
    return { appId: this.appId, channel, uid, token };
  }
}
