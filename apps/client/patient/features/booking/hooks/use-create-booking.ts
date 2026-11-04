import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookingPayload, postBooking } from '@/features/booking/api';

// Books a slot. On completion, every cached day for this doctor is stale, so all of them are refreshed.
export function useCreateBooking(doctorSlug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ idempotencyKey, ...payload }: BookingPayload & { idempotencyKey: string }) =>
      postBooking(payload, idempotencyKey),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['slots', doctorSlug] });
    },
  });
}
