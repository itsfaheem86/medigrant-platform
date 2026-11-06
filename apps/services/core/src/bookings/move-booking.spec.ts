// Nest ships as ES modules, which Jest cannot load here, so the service's imports are stubbed.
jest.mock('@nestjs/config', () => ({ ConfigService: class {} }));
jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    BadRequestException: class extends HttpError {},
    ConflictException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
  };
});
jest.mock('../generated/prisma/client', () => ({ Prisma: { PrismaClientKnownRequestError: class extends Error {} } }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../video/video.service', () => ({ VideoService: class {} }));
jest.mock('../slots/slots.service', () => ({ SlotsService: class {} }));
jest.mock('./booking-payments.service', () => ({ BookingPaymentsService: class {}, BOOKING_EMAIL_SELECT: {}, HOLD_MINUTES: 30, paymentSummary: () => undefined }));

import { ConflictException } from '@nestjs/common';
import { BookingsService } from './bookings.service';

const PREVIOUS = new Date('2031-03-04T10:00:00Z');
const NEXT = '2031-03-04T11:00:00.000Z';
const NEXT_END = '2031-03-04T11:30:00.000Z';

function setup(openSlots: { startUtc: string; endUtc: string }[]) {
  const moved = { id: 'b1', startUtc: new Date(NEXT), endUtc: new Date(NEXT_END), timezone: 'UTC', patientEmail: 'p@example.test' };
  const tx = {
    booking: {
      findFirst: jest.fn().mockResolvedValue({ id: 'b1', doctorId: 'd1', status: 'confirmed', startUtc: PREVIOUS }),
      update: jest.fn().mockResolvedValue(moved),
    },
    hospital: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
  };
  const prisma = { withTenant: jest.fn((_ctx: unknown, fn: (t: typeof tx) => unknown) => fn(tx)) };
  const slots = { getOpenSlots: jest.fn().mockResolvedValue({ slots: openSlots }) };
  const payments = { queueMovedEmail: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn() };
  const service = new BookingsService(prisma as never, slots as never, payments as never, {} as never, config as never);
  return { service, tx, payments };
}

describe('moving a booking', () => {
  it('queues the moved email in the same transaction, with the previous time', async () => {
    const { service, tx, payments } = setup([{ startUtc: NEXT, endUtc: NEXT_END }]);
    const result = await service.moveBooking('h1', 'b1', NEXT);
    expect(payments.queueMovedEmail).toHaveBeenCalledTimes(1);
    expect(payments.queueMovedEmail.mock.calls[0][0]).toBe(tx);
    expect(payments.queueMovedEmail.mock.calls[0][2]).toEqual(PREVIOUS);
    expect(result).toEqual({ id: 'b1', startUtc: new Date(NEXT), endUtc: new Date(NEXT_END), timezone: 'UTC' });
  });

  it('sends no email when the new slot is not open', async () => {
    const { service, tx, payments } = setup([]);
    await expect(service.moveBooking('h1', 'b1', NEXT)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.booking.update).not.toHaveBeenCalled();
    expect(payments.queueMovedEmail).not.toHaveBeenCalled();
  });
});
