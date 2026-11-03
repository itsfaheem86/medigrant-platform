import { z } from 'zod';
import { SLUG_RE } from '@/features/staff/hooks/use-slug-check';

export const settingsSchema = z.object({
  displayName: z.string().trim().min(2, 'Enter a public name').max(120),
  slug: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(60)
    .regex(SLUG_RE, 'Use lowercase letters, numbers and single hyphens'),
  durationMinutes: z.number().int().min(5).max(480),
  slotIntervalMinutes: z.number().int().min(5).max(240),
  bufferMinutes: z.number().int().min(0).max(120),
  minNoticeMinutes: z.number().int().min(0).max(10080),
  // The consultation fee in the hospital's currency (for example 50 or 49.95). Zero makes bookings free.
  fee: z.number({ message: 'Enter an amount, or 0 for free' }).min(0, 'The fee cannot be negative').max(10000),
  offersInPerson: z.boolean(),
  offersVideo: z.boolean(),
}).refine((v) => v.offersInPerson || v.offersVideo, {
  message: 'Offer in-person visits, video visits, or both',
  path: ['offersVideo'],
});
export type SettingsValues = z.infer<typeof settingsSchema>;
