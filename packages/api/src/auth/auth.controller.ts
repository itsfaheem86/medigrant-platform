import { Body, Controller, Get, HttpCode, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { enforceRateLimit, FIFTEEN_MINUTES, MINUTE } from '../common/rate-limit';
import { AuthService } from './auth.service';
import { CurrentUser } from './current-user.decorator';
import { ChoosePlanDto } from './dto/choose-plan.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterHospitalDto } from './dto/register-hospital.dto';
import { ACCESS_COOKIE, JwtAuthGuard } from './jwt-auth.guard';
import { AuthUser } from '../tenant/tenant';

const COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // Brute-force guard: 10 attempts per IP and email every 15 minutes.
    enforceRateLimit(`login:${req.ip}:${dto.email.toLowerCase()}`, 10, FIFTEEN_MINUTES);
    const { token, user } = await this.auth.login(dto);
    res.cookie(ACCESS_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: COOKIE_MAX_AGE_MS,
    });
    return user;
  }

  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(ACCESS_COOKIE, { httpOnly: true, sameSite: 'lax' });
    return { ok: true };
  }

  @Post('register-hospital')
  registerHospital(@Body() dto: RegisterHospitalDto) {
    return this.auth.registerHospital(dto);
  }

  // Password reset, step 1: emails a link. Same answer whether or not the account exists.
  @Post('password/forgot')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    enforceRateLimit(`forgot:${req.ip}`, 5, FIFTEEN_MINUTES);
    return this.auth.requestPasswordReset(dto.email);
  }

  // Password reset, step 2: sets the new password from the emailed token.
  @Post('password/reset')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    enforceRateLimit(`reset:${req.ip}`, 10, FIFTEEN_MINUTES);
    return this.auth.resetPassword(dto.token, dto.password);
  }

  // Live check while the admin types the profile link. Only the answer (free or taken) is returned.
  @Get('hospital-slug-available')
  hospitalSlugAvailable(@Query('slug') slug: string, @Req() req: Request) {
    enforceRateLimit(`slug:${req.ip}`, 60, MINUTE);
    if (!/^[a-z0-9-]{3,60}$/.test(slug ?? '')) return { available: false };
    return this.auth.hospitalSlugAvailable(slug);
  }

  // Step 2 of hospital sign-up: the plan. Uses the setup token from step 1.
  @Post('register-hospital/plan')
  @HttpCode(200)
  async choosePlan(@Body() dto: ChoosePlanDto, @Res({ passthrough: true }) res: Response) {
    const { token, ...result } = await this.auth.choosePlan(dto);
    // Free is active now, so sign the admin in as a login would.
    if (token) {
      res.cookie(ACCESS_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: COOKIE_MAX_AGE_MS,
      });
    }
    return result;
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }
}
