import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AccessRelay } from './access-relay.service';

// Publishes access changes to the payments service. Global, so any service can queue a change in its own transaction.
@Global()
@Module({
  imports: [PrismaModule],
  providers: [AccessRelay],
})
export class AccessModule {}
