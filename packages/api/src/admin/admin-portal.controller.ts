import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { ACCESS_COOKIE } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../tenant/tenant';
import { BookingQueryDto, UpdateBookingStatusDto } from './dto/booking.dto';
import { QaDto } from './dto/qa.dto';
import { UpdateProfileDto } from './dto/profile.dto';
import { BookingsAdminService } from './bookings-admin.service';
import { DashboardService } from './dashboard.service';
import { ProfileService } from './profile.service';
import { QaService } from './qa.service';

// Bookings, Q&A, dashboard, and the signed-in user's own profile.
@ApiTags('admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminPortalController {
  constructor(
    private readonly bookings: BookingsAdminService,
    private readonly qa: QaService,
    private readonly dashboard: DashboardService,
    private readonly profile: ProfileService,
    private readonly jwt: JwtService,
  ) {}

  @Get('bookings')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  listBookings(@CurrentUser() user: AuthUser, @Query() query: BookingQueryDto) {
    return this.bookings.list(user, query);
  }

  @Patch('bookings/:id')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  updateBooking(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateBookingStatusDto) {
    return this.bookings.updateStatus(user, id, dto.status);
  }

  @Get('qa')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  listQa(@CurrentUser() user: AuthUser) {
    return this.qa.list(user);
  }

  @Post('qa')
  @Roles('hospital_admin')
  createQa(@CurrentUser() user: AuthUser, @Body() dto: QaDto) {
    return this.qa.create(user, dto);
  }

  @Patch('qa/:id')
  @Roles('hospital_admin')
  updateQa(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: QaDto) {
    return this.qa.update(user, id, dto);
  }

  @Delete('qa/:id')
  @Roles('hospital_admin')
  @HttpCode(200)
  deleteQa(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.qa.remove(user, id);
  }

  // The doctor (their own visits) or an admin accepts a patient's request to join a video visit.
  @Patch('bookings/:id/video/accept')
  @Roles('hospital_admin', 'manager', 'doctor')
  acceptVideo(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.bookings.acceptVideo(user, id);
  }

  @Get('dashboard')
  @Roles('hospital_admin', 'manager', 'front_desk')
  overview(@CurrentUser() user: AuthUser) {
    return this.dashboard.overview(user);
  }

  @Get('profile')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk', 'owner')
  getProfile(@CurrentUser() user: AuthUser) {
    return this.profile.get(user);
  }

  @Patch('profile')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk', 'owner')
  // A password change ends every other session. This session gets a fresh cookie, so the admin stays signed in.
  async updateProfile(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto, @Res({ passthrough: true }) res: Response) {
    const updated = await this.profile.update(user, dto);
    if (dto.newPassword) {
      const token = await this.jwt.signAsync({ sub: user.sub, role: user.role, hospitalId: user.hospitalId });
      res.cookie(ACCESS_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 8 * 60 * 60 * 1000,
      });
    }
    return updated;
  }
}
