'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountApi } from '../api';

export const PATIENT_ME_KEY = ['patient', 'me'] as const;

// Null when nobody is signed in. A 401 from the API is the normal signed-out answer, not an error.
export function usePatientMe() {
  return useQuery({
    queryKey: PATIENT_ME_KEY,
    queryFn: async () => {
      try {
        return await accountApi.me();
      } catch {
        return null;
      }
    },
    staleTime: 60_000,
  });
}

export function usePatientLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.login,
    onSuccess: (me) => queryClient.setQueryData(PATIENT_ME_KEY, me),
  });
}

export function usePatientRegister() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.register,
    onSuccess: (me) => queryClient.setQueryData(PATIENT_ME_KEY, me),
  });
}

export function useUpdatePatient() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.updateMe,
    onSuccess: (me) => queryClient.setQueryData(PATIENT_ME_KEY, me),
  });
}

export function useChangePatientPassword() {
  return useMutation({ mutationFn: accountApi.changePassword });
}

export function usePatientLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.logout,
    onSuccess: () => {
      queryClient.setQueryData(PATIENT_ME_KEY, null);
      queryClient.removeQueries({ queryKey: ['patient', 'bookings'] });
    },
  });
}
