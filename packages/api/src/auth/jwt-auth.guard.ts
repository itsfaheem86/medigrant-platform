import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, tenantFromUser } from '../tenant/tenant';

export const ACCESS_COOKIE = 'access_token';

// Reads the httpOnly access cookie and checks the account is still active. The tenant context is set per query.
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = (req.cookies as Record<string, string> | undefined)?.[ACCESS_COOKIE];
    if (!token) throw new UnauthorizedException();
    let user: AuthUser;
    try {
      user = await this.jwt.verifyAsync<AuthUser>(token);
    } catch {
      throw new UnauthorizedException();
    }
    // A token is valid for 8 hours, so a person deactivated mid-session would keep access. Check the row on each request.
    // The hospital is checked too. A session from before a hospital was suspended, or from a hospital still waiting
    // for its plan or payment, must not keep working.
    const staff = await this.prisma.withTenant(tenantFromUser(user), (tx) =>
      tx.staff.findUnique({
        where: { id: user.sub },
        select: { deactivatedAt: true, passwordChangedAt: true, hospital: { select: { status: true } } },
      }),
    );
    if (!staff || staff.deactivatedAt) throw new UnauthorizedException();
    // A password change ends sessions that were issued before it (iat is in seconds).
    const issuedAt = (user as AuthUser & { iat?: number }).iat ?? 0;
    if (staff.passwordChangedAt && Math.floor(staff.passwordChangedAt.getTime() / 1000) > issuedAt) {
      throw new UnauthorizedException();
    }
    if (user.role !== 'owner' && staff.hospital?.status !== 'active') throw new UnauthorizedException();
    req.user = user;
    return true;
  }
}
