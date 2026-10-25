// Values the admin portal and the patient site both use. Import from '@medigrant/shared'.
// The API builds to CommonJS with Nest and keeps its own copy of the slug rule (src/doctors/slug.ts). If you change
// a rule here, change it there too.

export const ROLES = ['owner', 'hospital_admin', 'manager', 'doctor', 'front_desk'] as const;
export type Role = (typeof ROLES)[number];

// Roles an admin can add from the Staff page. Owners and hospital admins are not added that way.
export const ADDABLE_ROLES = ['doctor', 'manager', 'front_desk'] as const;
export type AddableRole = (typeof ADDABLE_ROLES)[number];

export const PLAN_CODES = ['free', 'pro'] as const;
export type PlanCode = (typeof PLAN_CODES)[number];

export const HOSPITAL_STATUSES = ['pending', 'active', 'suspended'] as const;
export type HospitalStatus = (typeof HOSPITAL_STATUSES)[number];

export const BOOKING_STATUSES = ['confirmed', 'completed', 'cancelled'] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_SOURCES = ['manual', 'chat'] as const;
export type BookingSource = (typeof BOOKING_SOURCES)[number];

// Profile links for doctors: lowercase words joined by single hyphens.
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 60;
