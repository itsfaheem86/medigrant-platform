import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthUser } from '../tenant/tenant';

// Returns the user that JwtAuthGuard attached to the request.
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest<{ user: AuthUser }>().user;
});
