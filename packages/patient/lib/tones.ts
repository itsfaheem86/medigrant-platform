// Colour tones for cards, avatars and icons. Each entry is a full class string so Tailwind can see it.
export const TONES = [
  { bg: 'from-teal-500 to-emerald-600', soft: 'bg-teal-100 text-teal-700', ring: 'ring-teal-200' },
  { bg: 'from-indigo-500 to-violet-600', soft: 'bg-indigo-100 text-indigo-700', ring: 'ring-indigo-200' },
  { bg: 'from-rose-500 to-pink-600', soft: 'bg-rose-100 text-rose-700', ring: 'ring-rose-200' },
  { bg: 'from-amber-400 to-orange-500', soft: 'bg-amber-100 text-amber-800', ring: 'ring-amber-200' },
  { bg: 'from-sky-500 to-blue-600', soft: 'bg-sky-100 text-sky-700', ring: 'ring-sky-200' },
  { bg: 'from-fuchsia-500 to-purple-600', soft: 'bg-fuchsia-100 text-fuchsia-700', ring: 'ring-fuchsia-200' },
] as const;

export type Tone = (typeof TONES)[number];

// Same name or slug always gets the same tone, so a doctor keeps their colour across pages.
export function toneFor(seed: string): Tone {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[hash % TONES.length];
}

// Specialty tones: fixed so the same specialty looks the same everywhere.
export const SPECIALTY_TONE: Record<string, Tone> = {
  cardiology: TONES[2],
  gastroenterology: TONES[3],
  dermatology: TONES[5],
  'general-practice': TONES[0],
  pediatrics: TONES[4],
  ophthalmology: TONES[1],
};
