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
import { BookingDetailsDto, MoveBookingDto, SlotRangeDto, StaffBookingDto } from './dto/staff-booking.dto';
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

  // Front desk booking. Doctors and their slots are listed here so front desk never needs the staff list.
  @Get('bookings/doctors')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  bookableDoctors(@CurrentUser() user: AuthUser) {
    return this.bookings.bookableDoctors(user);
  }

  @Get('bookings/doctors/:id/slots')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  doctorSlots(@CurrentUser() user: AuthUser, @Param('id') id: string, @Query() query: SlotRangeDto) {
    return this.bookings.doctorSlots(user, id, query.from, query.to);
  }

  @Post('bookings')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  createBooking(@CurrentUser() user: AuthUser, @Body() dto: StaffBookingDto) {
    return this.bookings.createBooking(user, dto);
  }

  @Patch('bookings/:id/details')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  updateBookingDetails(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: BookingDetailsDto) {
    return this.bookings.updateDetails(user, id, dto);
  }

  @Patch('bookings/:id/time')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  moveBooking(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: MoveBookingDto) {
    return this.bookings.move(user, id, dto.startUtc);
  }

  @Get('bookings/:id/receipt')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  receipt(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.bookings.receipt(user, id);
  }

  // For taking the fee: the payments service records cash with it, or opens a card link the patient pays.
  @Post('bookings/:id/payment-token')
  @Roles('hospital_admin', 'manager', 'front_desk')
  paymentToken(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.bookings.paymentToken(user, id);
  }

  @Get('qa')
  @Roles('hospital_admin', 'manager', 'front_desk')
  listQa(@CurrentUser() user: AuthUser) {
    return this.qa.list(user);
  }

  @Post('qa')
  @Roles('hospital_admin')
  createQa(@CurrentUser() user: AuthUser, @Body() dto: QaDto) {
    return this.qa.create(user, dto);
  }

  // Embeds the Q&A entries that have no embedding yet, for example entries saved before retrieval was turned on.
  @Post('qa/reindex')
  @Roles('hospital_admin')
  @HttpCode(200)
  reindexQa(@CurrentUser() user: AuthUser) {
    return this.qa.reindex(user);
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

  // The doctor accepts a patient's request to join one of their own video visits.
  @Patch('bookings/:id/video/accept')
  @Roles('doctor')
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
