import { MalformedBillingMessage, parseBillingMessage } from './billing-sync';

// The shapes the payments service sends on the billing queue. A message that fails here can never apply, so it is dropped.
describe('parseBillingMessage', () => {
  const parse = (value: unknown) => parseBillingMessage(JSON.stringify(value));

  it('reads a subscription copy', () => {
    const m = parse({ id: 'm1', type: 'subscription.updated', hospitalId: 'h1', version: 3, plan: 'pro', status: 'active' });
    expect(m.type).toBe('subscription.updated');
  });

  it('reads a paid booking, by card or cash', () => {
    const m = parse({ id: 'm2', type: 'booking.paid', hospitalId: 'h1', bookingId: 'b1', method: 'cash', paidAt: '2026-11-03T10:00:00Z' });
    expect(m).toMatchObject({ type: 'booking.paid', bookingId: 'b1', method: 'cash' });
  });

  it('refuses a paid booking without a known method or a time', () => {
    expect(() => parse({ type: 'booking.paid', hospitalId: 'h1', bookingId: 'b1', method: 'cheque', paidAt: '2026-11-03T10:00:00Z' })).toThrow(
      MalformedBillingMessage,
    );
    expect(() => parse({ type: 'booking.paid', hospitalId: 'h1', bookingId: 'b1', method: 'card' })).toThrow(MalformedBillingMessage);
  });

  it('reads the card payments switch, which needs a version', () => {
    expect(parse({ type: 'hospital.card_payments', hospitalId: 'h1', version: 2, enabled: true })).toMatchObject({ enabled: true });
    expect(() => parse({ type: 'hospital.card_payments', hospitalId: 'h1', enabled: true })).toThrow(MalformedBillingMessage);
  });

  it('drops an unknown type and anything that is not JSON', () => {
    expect(() => parse({ type: 'booking.moved', hospitalId: 'h1' })).toThrow(MalformedBillingMessage);
    expect(() => parseBillingMessage('not json')).toThrow(MalformedBillingMessage);
  });
});
