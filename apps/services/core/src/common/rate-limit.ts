import { applyDecorators, CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable, SetMetadata, UseGuards } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';

export const MINUTE = 60 * 1000;
export const FIFTEEN_MINUTES = 15 * MINUTE;
export const HOUR = 60 * MINUTE;

type RateLimitOptions = {
  // Names the limit, so two routes never share a counter.
  scope: string;
  max: number;
  windowMs: number;
  // Count attempts per IP and email, rather than per IP alone.
  byEmail?: boolean;
};

const RATE_LIMIT_METADATA = 'rate-limit';

// Sliding-window counters, kept in memory. Each API instance counts on its own, so move this to Redis before running
// more than one replica.
const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000;

function countHit(key: string, max: number, windowMs: number): void {
  const now = Date.now();
  if (hits.size > MAX_KEYS) hits.clear();
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= max) {
    throw new HttpException('Too many attempts. Please wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
  }
  recent.push(now);
  hits.set(key, recent);
}

// Runs before the handler, for routes marked with @RateLimit. Local test runs can turn it off with
// RATE_LIMIT_DISABLED=true in the local .env.
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.get<RateLimitOptions | undefined>(RATE_LIMIT_METADATA, context.getHandler());
    if (!options || process.env.RATE_LIMIT_DISABLED === 'true') return true;

    const req = context.switchToHttp().getRequest<Request>();
    const email = options.byEmail ? String((req.body as { email?: unknown } | undefined)?.email ?? '').toLowerCase() : '';
    countHit(`${options.scope}:${req.ip}:${email}`, options.max, options.windowMs);
    return true;
  }
}

// Usage: @RateLimit({ scope: 'login', max: 10, windowMs: FIFTEEN_MINUTES, byEmail: true })
export function RateLimit(options: RateLimitOptions) {
  return applyDecorators(SetMetadata(RATE_LIMIT_METADATA, options), UseGuards(RateLimitGuard));
}
