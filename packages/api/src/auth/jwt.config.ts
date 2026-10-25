import { ConfigService } from '@nestjs/config';
import { JwtModuleOptions } from '@nestjs/jwt';

// Shared by every module that verifies or signs tokens, so they all use one secret and expiry.
export const jwtOptions = (config: ConfigService): JwtModuleOptions => ({
  secret: config.getOrThrow<string>('JWT_SECRET'),
  signOptions: { expiresIn: '8h' },
});
