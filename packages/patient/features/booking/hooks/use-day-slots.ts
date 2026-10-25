import { useQuery } from '@tanstack/react-query';
import { fetchDaySlots } from '@/features/booking/api';

// Cached slot list for one doctor on one clinic day. Disabled for days with no bookable times.
export function useDaySlots({
  doctorSlug,
  day,
  timezone,
  enabled,
}: {
  doctorSlug: string;
  day: string;
  timezone: string;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: ['slots', doctorSlug, day, timezone],
    queryFn: () => fetchDaySlots(doctorSlug, day, timezone),
    enabled,
  });
}
