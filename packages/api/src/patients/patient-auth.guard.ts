import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { PATIENT_COOKIE, PATIENT_TOKEN_PURPOSE } from './patients.service';

// Reads the patient session cookie. A staff token has no patient purpose, so it is refused here.
@Injectable()
export class PatientAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { patientId?: string }>();
    const token = (req.cookies as Record<string, string> | undefined)?.[PATIENT_COOKIE];
    if (!token) throw new UnauthorizedException();

    let claims: { purpose?: string; sub: string; iat?: number };
    try {
      claims = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (claims.purpose !== PATIENT_TOKEN_PURPOSE) throw new UnauthorizedException();

    // A password reset ends sessions issued before it. The patient row is checked on every request.
    const patient = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.patient.findUnique({ where: { id: claims.sub }, select: { id: true, passwordChangedAt: true } }),
    );
    if (!patient) throw new UnauthorizedException();
    if (patient.passwordChangedAt && Math.floor(patient.passwordChangedAt.getTime() / 1000) > (claims.iat ?? 0)) {
      throw new UnauthorizedException();
    }

    req.patientId = patient.id;
    return true;
  }
}
