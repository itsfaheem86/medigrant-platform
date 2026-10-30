import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { MailerService } from '../mail/mailer.service';
import { PatientAuthGuard } from './patient-auth.guard';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions })],
  controllers: [PatientsController],
  providers: [PatientsService, PatientAuthGuard, MailerService],
  exports: [PatientsService],
})
export class PatientsModule {}
