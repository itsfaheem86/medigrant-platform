import { useMutation, useQueryClient } from '@tanstack/react-query';
import { postBooking } from '@/features/booking/api';

// Books a slot. On completion, every cached day for this doctor is stale, so all of them are refreshed.
export function useCreateBooking(doctorSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: postBooking,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['slots', doctorSlug] });
    },
  });
}
