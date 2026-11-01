import { randomBytes } from 'crypto';

// Lowercase words joined by single hyphens. Used for patient URLs, for example /doctors/dr-sara-ahmed.
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'doctor';
}

// A new doctor's starting slug. The random suffix keeps two doctors with the same name apart.
export function newDoctorSlug(name: string): string {
  return `${slugify(name)}-${randomBytes(2).toString('hex')}`;
}
