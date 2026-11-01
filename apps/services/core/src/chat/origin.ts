// The embed widget only works on sites the hospital listed. A request without an Origin header is never an embed call.
export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return false;
  return allowedOrigins.includes(origin);
}
