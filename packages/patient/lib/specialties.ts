import { Activity, Baby, Eye, HeartPulse, Smile, Stethoscope, type LucideIcon } from 'lucide-react';

// Icon and a short plain-language description for each known specialty slug.
// Unknown specialties fall back to the generic stethoscope and a neutral line.
export const SPECIALTY_INFO: Record<string, { icon: LucideIcon; description: string }> = {
  cardiology: {
    icon: HeartPulse,
    description: 'Heart and blood vessel care, from routine checks to follow-up after a diagnosis.',
  },
  gastroenterology: {
    icon: Activity,
    description: 'Stomach, bowel, liver and digestive concerns, including persistent pain and reflux.',
  },
  dermatology: {
    icon: Smile,
    description: 'Skin, hair and nail conditions, rashes, moles, and cosmetic skin concerns.',
  },
  'general-practice': {
    icon: Stethoscope,
    description: 'Your first stop for everyday health questions, check-ups and referrals.',
  },
  pediatrics: {
    icon: Baby,
    description: 'Health care for babies, children and teenagers, from vaccines to growth checks.',
  },
  ophthalmology: {
    icon: Eye,
    description: 'Eye health, vision changes, and eye conditions that need a specialist.',
  },
};

export function specialtyInfo(slug: string) {
  return SPECIALTY_INFO[slug] ?? { icon: Stethoscope, description: 'Doctors offering care in this specialty.' };
}
