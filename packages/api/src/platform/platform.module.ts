import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { PlatformController } from './platform.controller';
import { PlatformService } from './platform.service';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions }), EmbeddingsModule],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformModule {}
