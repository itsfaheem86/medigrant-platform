import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { jwtOptions } from '../auth/jwt.config';
import { AdminPortalController } from './admin-portal.controller';
import { AdminStaffController } from './admin-staff.controller';
import { BookingsAdminService } from './bookings-admin.service';
import { DashboardService } from './dashboard.service';
import { ProfileService } from './profile.service';
import { QaService } from './qa.service';
import { StaffService } from './staff.service';

@Module({
  imports: [JwtModule.registerAsync({ inject: [ConfigService], useFactory: jwtOptions })],
  controllers: [AdminStaffController, AdminPortalController],
  providers: [StaffService, BookingsAdminService, QaService, DashboardService, ProfileService],
})
export class AdminModule {}
