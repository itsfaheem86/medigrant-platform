import { useQuery } from '@tanstack/react-query';
import { fetchDaySlots } from '@/features/booking/api';

// Cached slot list for one doctor on one clinic day. Disabled for days with no bookable times.
export function useDaySlots({
  doctorId,
  day,
  timezone,
  enabled,
}: {
  doctorId: string;
  day: string;
  timezone: string;
  enabled: boolean;
}) {
  return useQuery({
    queryKey: ['slots', doctorId, day, timezone],
    queryFn: () => fetchDaySlots(doctorId, day, timezone),
    enabled,
  });
}
