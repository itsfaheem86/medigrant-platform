'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountApi } from '../api';

export const BOOKINGS_KEY = ['patient', 'bookings'] as const;

export function useAccountBookings(enabled: boolean) {
  return useQuery({ queryKey: BOOKINGS_KEY, queryFn: accountApi.bookings, enabled, staleTime: 30_000 });
}

export function useRequestVideo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.requestVideo,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BOOKINGS_KEY }),
  });
}

export function useJoinVideo() {
  return useMutation({ mutationFn: accountApi.joinVideo });
}

export function useCancelBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.cancelBooking,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: BOOKINGS_KEY }),
  });
}
