import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { BookingsModule } from '../bookings/bookings.module';
import { SlotsModule } from '../slots/slots.module';
import { AdminHospitalController } from './admin-hospital.controller';
import { AdminPortalController } from './admin-portal.controller';
import { AdminStaffController } from './admin-staff.controller';
import { BookingsAdminService } from './bookings-admin.service';
import { DashboardService } from './dashboard.service';
import { HospitalService } from './hospital.service';
import { ProfileService } from './profile.service';
import { QaService } from './qa.service';
import { StaffService } from './staff.service';

@Module({
  imports: [
    JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions }),
    BookingsModule,
    SlotsModule,
    EmbeddingsModule,
  ],
  controllers: [AdminStaffController, AdminPortalController, AdminHospitalController],
  providers: [StaffService, BookingsAdminService, QaService, DashboardService, ProfileService, HospitalService],
})
export class AdminModule {}
