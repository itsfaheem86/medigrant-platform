import { HttpException, HttpStatus } from '@nestjs/common';

// Sliding-window limit for sign-in, password reset and availability checks. It is kept in memory, so each API
// instance counts on its own. Move it to Redis before running more than one replica.
const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000;

export function enforceRateLimit(key: string, max: number, windowMs: number): void {
  // Local test runs sign in as the same accounts many times. Set RATE_LIMIT_DISABLED=true in the local .env.
  if (process.env.RATE_LIMIT_DISABLED === 'true') return;
  const now = Date.now();
  if (hits.size > MAX_KEYS) hits.clear();
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= max) {
    throw new HttpException('Too many attempts. Please wait a few minutes and try again.', HttpStatus.TOO_MANY_REQUESTS);
  }
  recent.push(now);
  hits.set(key, recent);
}

export const MINUTE = 60 * 1000;
export const FIFTEEN_MINUTES = 15 * MINUTE;
