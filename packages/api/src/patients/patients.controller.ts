import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { enforceRateLimit, FIFTEEN_MINUTES, MINUTE } from '../common/rate-limit';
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

const COOKIE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const HOUR = 60 * MINUTE;

// Patient sign-up, sign-in, password reset, and the patient's own bookings. Patients use their own cookie, so a
// staff session never works here.
@ApiTags('patient-account')
@Controller('patient')
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @Post('auth/register')
  async register(@Body() dto: PatientRegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    enforceRateLimit(`patient-register:${req.ip}`, 10, HOUR);
    const patient = await this.patients.register(dto);
    await this.setSession(res, patient.id);
    return patient;
  }

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() dto: PatientLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    enforceRateLimit(`patient-login:${req.ip}:${dto.email.toLowerCase()}`, 10, FIFTEEN_MINUTES);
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
  forgot(@Body() dto: PatientForgotDto, @Req() req: Request) {
    enforceRateLimit(`patient-forgot:${req.ip}`, 5, FIFTEEN_MINUTES);
    return this.patients.requestPasswordReset(dto.email);
  }

  @Post('auth/reset')
  @HttpCode(200)
  reset(@Body() dto: PatientResetDto, @Req() req: Request) {
    enforceRateLimit(`patient-reset:${req.ip}`, 10, FIFTEEN_MINUTES);
    return this.patients.resetPassword(dto.token, dto.password);
  }

  @Get('account/bookings')
  @UseGuards(PatientAuthGuard)
  myBookings(@Req() req: Request & { patientId: string }) {
    return this.patients.myBookings(req.patientId);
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
