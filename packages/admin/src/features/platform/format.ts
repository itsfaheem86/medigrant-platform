// Shared by the owner pages that show money and payment status.
export const money = (cents: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);

export const PAYMENT_VARIANT = { paid: 'default', failed: 'destructive', refunded: 'secondary' } as const;
