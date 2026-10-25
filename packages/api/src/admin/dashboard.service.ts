import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  overview(user: AuthUser) {
    const hospitalId = user.hospitalId!;
    const now = new Date();
    const weekAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    return this.prisma.withTenant({ role: 'staff', hospitalId }, async (tx) => {
      const [doctorCount, upcomingThisWeek, byStatus, nextBookings] = await Promise.all([
        tx.doctor.count({ where: { hospitalId } }),
        tx.booking.count({
          where: { hospitalId, status: 'confirmed', startUtc: { gte: now, lte: weekAhead } },
        }),
        tx.booking.groupBy({ by: ['status'], where: { hospitalId }, _count: { _all: true } }),
        tx.booking.findMany({
          where: { hospitalId, status: 'confirmed', startUtc: { gte: now } },
          orderBy: { startUtc: 'asc' },
          take: 5,
          select: { id: true, startUtc: true, patientName: true, doctor: { select: { displayName: true } } },
        }),
      ]);

      return {
        doctorCount,
        upcomingThisWeek,
        bookingsByStatus: Object.fromEntries(byStatus.map((row) => [row.status, row._count._all])),
        nextBookings,
      };
    });
  }
}
