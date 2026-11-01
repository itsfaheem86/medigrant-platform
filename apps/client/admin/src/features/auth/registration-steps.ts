import { z } from 'zod';
import type { FieldPath } from 'react-hook-form';
import type { LucideIcon } from 'lucide-react';
import { Building2, MapPin, Sparkles, UserRound } from 'lucide-react';

export const schema = z.object({
  hospitalName: z.string().trim().min(2, 'Enter the hospital name').max(120),
  slug: z
    .string()
    .trim()
    .min(3, 'At least 3 characters')
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'Use lowercase letters, numbers and hyphens'),
  address: z.string().trim().max(300).optional(),
  timezone: z.string().min(1, 'Pick a timezone'),
  adminName: z.string().trim().min(2, 'Enter your name').max(120),
  adminEmail: z.email('Enter a valid email'),
  password: z.string().min(8, 'At least 8 characters'),
  plan: z.enum(['free', 'pro']),
});
export type FormValues = z.infer<typeof schema>;

export type Step = {
  title: string;
  label: string;
  icon: LucideIcon;
  fields: FieldPath<FormValues>[];
};

// Steps 1-3 create the hospital account when step 3 is continued. Step 4 chooses the plan for that hospital.
export const STEPS: Step[] = [
  { title: 'Tell us about your hospital', label: 'Hospital', icon: Building2, fields: ['hospitalName', 'slug', 'address'] },
  { title: 'Where and when you open', label: 'Location', icon: MapPin, fields: ['timezone'] },
  { title: 'Create the admin account', label: 'Admin', icon: UserRound, fields: ['adminName', 'adminEmail', 'password'] },
  { title: 'Choose a plan', label: 'Plan', icon: Sparkles, fields: ['plan'] },
];
export const ACCOUNT_STEP = 2;
export const PLAN_STEP = 3;
