import { SetMetadata } from '@nestjs/common';
import { AuthUser } from '../tenant/tenant';

export const ROLES_KEY = 'roles';

// Restricts a route to the listed roles. Use after JwtAuthGuard, so req.user is set.
export const Roles = (...roles: AuthUser['role'][]) => SetMetadata(ROLES_KEY, roles);
