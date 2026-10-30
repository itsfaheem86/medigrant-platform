import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { FIFTEEN_MINUTES, HOUR, RateLimit } from '../common/rate-limit';
import { PatientAuthGuard } from './patient-auth.guard';
import {
  PatientForgotDto,
  PatientLoginDto,
  PatientPasswordDto,
  PatientRegisterDto,
  PatientResetDto,
  PatientUpdateDto,
} from './dto/patient.dto';
import { PATIENT_COOKIE, PatientsService } from './patients.service';
import { VisitsService } from '../visits/visits.service';

const COOKIE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

// Patient sign-up, sign-in, password reset, and the patient's own bookings. Patients use their own cookie, so a
// staff session never works here.
@ApiTags('patient-account')
@Controller('patient')
export class PatientsController {
  constructor(
    private readonly patients: PatientsService,
    private readonly visits: VisitsService,
  ) {}

  // The in-app call for an accepted video visit, for the signed-in patient's own booking.
  @Post('account/bookings/:id/video/session')
  @HttpCode(200)
  @UseGuards(PatientAuthGuard)
  videoSession(@Req() req: Request & { patientId: string }, @Param('id') id: string) {
    return this.visits.patientSession(req.patientId, id);
  }

  // The doctor's note and attachments for one of the patient's own visits.
  @Get('account/bookings/:id/note')
  @UseGuards(PatientAuthGuard)
  visitNote(@Req() req: Request & { patientId: string }, @Param('id') id: string) {
    return this.visits.patientNote(req.patientId, id);
  }

  @Post('auth/register')
  @RateLimit({ scope: 'patient-register', max: 10, windowMs: HOUR })
  async register(@Body() dto: PatientRegisterDto, @Res({ passthrough: true }) res: Response) {
    const patient = await this.patients.register(dto);
    await this.setSession(res, patient.id);
    return patient;
  }

  @Post('auth/login')
  @HttpCode(200)
  @RateLimit({ scope: 'patient-login', max: 10, windowMs: FIFTEEN_MINUTES, byEmail: true })
  async login(@Body() dto: PatientLoginDto, @Res({ passthrough: true }) res: Response) {
    const patient = await this.patients.login(dto.email, dto.password);
    await this.setSession(res, patient.id);
    return patient;
  }

  @Post('auth/logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(PATIENT_COOKIE, { httpOnly: true, sameSite: 'lax' });
    return { ok: true };
  }

  @Get('auth/me')
  @UseGuards(PatientAuthGuard)
  me(@Req() req: Request & { patientId: string }) {
    return this.patients.me(req.patientId);
  }

  // Name and phone. The email is the sign-in address, so it is not changed here.
  @Patch('auth/me')
  @UseGuards(PatientAuthGuard)
  updateMe(@Req() req: Request & { patientId: string }, @Body() dto: PatientUpdateDto) {
    return this.patients.updateProfile(req.patientId, dto);
  }

  // Changing the password ends every other session. This session gets a fresh cookie, so it stays signed in.
  @Post('account/password')
  @HttpCode(200)
  @UseGuards(PatientAuthGuard)
  async changePassword(
    @Req() req: Request & { patientId: string },
    @Body() dto: PatientPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.patients.changePassword(req.patientId, dto.currentPassword, dto.newPassword);
    await this.setSession(res, req.patientId);
    return { ok: true };
  }

  @Post('auth/forgot')
  @HttpCode(200)
  @RateLimit({ scope: 'patient-forgot', max: 5, windowMs: FIFTEEN_MINUTES })
  forgot(@Body() dto: PatientForgotDto) {
    return this.patients.requestPasswordReset(dto.email);
  }

  @Post('auth/reset')
  @HttpCode(200)
  @RateLimit({ scope: 'patient-reset', max: 10, windowMs: FIFTEEN_MINUTES })
  reset(@Body() dto: PatientResetDto) {
    return this.patients.resetPassword(dto.token, dto.password);
  }

  @Get('account/bookings')
  @UseGuards(PatientAuthGuard)
  myBookings(@Req() req: Request & { patientId: string }) {
    return this.patients.myBookings(req.patientId);
  }

  @Get('account/bookings/:id/receipt')
  @UseGuards(PatientAuthGuard)
  receipt(@Req() req: Request & { patientId: string }, @Param('id') id: string) {
    return this.patients.receipt(req.patientId, id);
  }

  // Asks the doctor to let the patient into a video visit.
  @Post('account/bookings/:id/video/request')
  @HttpCode(200)
  @UseGuards(PatientAuthGuard)
  requestVideo(@Req() req: Request & { patientId: string }, @Param('id') id: string) {
    return this.patients.requestVideo(req.patientId, id);
  }

  // Gives the join link, once the doctor has accepted.
  @Post('account/bookings/:id/video/join')
  @HttpCode(200)
  @UseGuards(PatientAuthGuard)
  joinVideo(@Req() req: Request & { patientId: string }, @Param('id') id: string) {
    return this.patients.joinVideo(req.patientId, id);
  }

  @Post('account/bookings/:id/cancel')
  @HttpCode(200)
  @UseGuards(PatientAuthGuard)
  cancel(@Req() req: Request & { patientId: string }, @Param('id') id: string) {
    return this.patients.cancelBooking(req.patientId, id);
  }

  private async setSession(res: Response, patientId: string) {
    const token = await this.patients.signSession(patientId);
    res.cookie(PATIENT_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: COOKIE_MAX_AGE_MS,
    });
  }
}
