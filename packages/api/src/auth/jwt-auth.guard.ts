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
    const staff = await this.prisma.withTenant(tenantFromUser(user), (tx) =>
      tx.staff.findUnique({ where: { id: user.sub }, select: { deactivatedAt: true } }),
    );
    if (!staff || staff.deactivatedAt) throw new UnauthorizedException();
    req.user = user;
    return true;
  }
}
