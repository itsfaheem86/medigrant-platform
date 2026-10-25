import { create } from 'zustand';

// The slot the patient picked before filling in the form. Kept in a store so the slot list and the form can be separate components.
type BookingDraft = {
  startUtc: string | null;
  localLabel: string | null;
  select: (startUtc: string, localLabel: string) => void;
  clear: () => void;
};

export const useBookingDraft = create<BookingDraft>((set) => ({
  startUtc: null,
  localLabel: null,
  select: (startUtc, localLabel) => set({ startUtc, localLabel }),
  clear: () => set({ startUtc: null, localLabel: null }),
}));
