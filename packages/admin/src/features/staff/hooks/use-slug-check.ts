import { useEffect, useState } from 'react';
import { SLUG_PATTERN as SLUG_RE } from '@medigrant/shared';
import { useSlugAvailableQuery } from '@/services/api';

export { SLUG_RE };

export type SlugStatus = 'unchanged' | 'invalid' | 'checking' | 'available' | 'taken';

// Waits until the typing pauses, then asks the API whether the slug is free across all hospitals.
// The API checks again on save, so a slug taken in the meantime is still refused.
export function useSlugCheck(doctorId: string, slug: string, currentSlug: string): SlugStatus {
  const [debounced, setDebounced] = useState(slug);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(slug), 400);
    return () => clearTimeout(timer);
  }, [slug]);

  const unchanged = debounced === currentSlug;
  const valid = debounced.length >= 3 && SLUG_RE.test(debounced);
  const shouldCheck = valid && !unchanged;

  const { data, isFetching } = useSlugAvailableQuery({ slug: debounced, doctorId }, { skip: !shouldCheck });

  if (slug !== debounced) return 'checking';
  if (unchanged) return 'unchanged';
  if (!valid) return 'invalid';
  if (isFetching || !data) return 'checking';
  return data.available ? 'available' : 'taken';
}
