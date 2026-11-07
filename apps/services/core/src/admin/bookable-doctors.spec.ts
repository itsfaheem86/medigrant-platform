// Nest ships as ES modules, which Jest cannot load here, so the service's imports are stubbed.
jest.mock('@nestjs/common', () => {
  class HttpError extends Error {}
  return {
    Injectable: () => () => undefined,
    BadRequestException: class extends HttpError {},
    ForbiddenException: class extends HttpError {},
    NotFoundException: class extends HttpError {},
  };
});
jest.mock('../generated/prisma/client', () => ({ Prisma: {} }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../bookings/bookings.service', () => ({ BookingsService: class {} }));
jest.mock('../bookings/booking-payments.service', () => ({ BookingPaymentsService: class {} }));
jest.mock('../slots/slots.service', () => ({ SlotsService: class {} }));
jest.mock('../storage/storage.service', () => ({ StorageService: class {} }));

import { BookingsAdminService } from './bookings-admin.service';

describe('bookable doctors', () => {
  it('gives each doctor the hospital currency, without the nested hospital', async () => {
    const tx = {
      doctor: {
        findMany: jest.fn().mockResolvedValue([{ id: 'd1', displayName: 'Dr. Lee', feeCents: 4400, hospital: { currency: 'aud' } }]),
      },
    };
    const prisma = { withTenant: jest.fn((_ctx: unknown, fn: (t: typeof tx) => unknown) => fn(tx)) };
    const service = new BookingsAdminService(prisma as never, {} as never, {} as never, {} as never, {} as never);

    const result = await service.bookableDoctors({ role: 'front_desk', hospitalId: 'h1', sub: 's1' } as never);

    expect(result).toEqual([{ id: 'd1', displayName: 'Dr. Lee', feeCents: 4400, currency: 'aud' }]);
  });
});
