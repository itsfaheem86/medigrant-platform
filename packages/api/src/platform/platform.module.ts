import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { BillingModule } from '../billing/billing.module';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions }), EmbeddingsModule, BillingModule],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformModule {}
