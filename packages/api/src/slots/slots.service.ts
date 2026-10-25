import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { computeOpenSlots, formatInZone, isValidTimeZone, zonedToUtc } from './slot-math';

const MAX_RANGE_DAYS = 31;
const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class SlotsService {
  constructor(private readonly prisma: PrismaService) {}

  // Slots are computed in the hospital's timezone. The viewer's timezone only changes
  // how the times are displayed, so every client sees the same availability.
  async getOpenSlots(doctorId: string, from: string, to: string, viewerTimezone?: string) {
    const fromMs = Date.parse(`${from}T00:00:00Z`);
    const toMs = Date.parse(`${to}T00:00:00Z`);
    if (Number.isNaN(fromMs) || Number.isNaN(toMs) || toMs < fromMs) {
      throw new BadRequestException('from and to must be YYYY-MM-DD dates, with to on or after from');
    }
    if ((toMs - fromMs) / DAY_MS + 1 > MAX_RANGE_DAYS) {
      throw new BadRequestException(`Date range can be at most ${MAX_RANGE_DAYS} days`);
    }
    if (viewerTimezone && !isValidTimeZone(viewerTimezone)) {
      throw new BadRequestException(`Unknown timezone: ${viewerTimezone}`);
    }

    // Public context: only doctors of active hospitals are visible.
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({
        where: { id: doctorId },
        include: {
          hospital: { select: { timezone: true } },
          workingHours: true,
          dateOverrides: {
            where: { date: { gte: new Date(fromMs), lte: new Date(toMs) } },
          },
        },
      }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');

    const hospitalTz = doctor.hospital.timezone;
    const windowStart = zonedToUtc(from, 0, hospitalTz);
    const windowEnd = zonedToUtc(to, 24 * 60, hospitalTz);

    // doctor_busy_intervals returns time ranges only, never patient details.
    const busy = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.$queryRaw<{ startUtc: Date; endUtc: Date }[]>`
        SELECT "startUtc", "endUtc" FROM doctor_busy_intervals(${doctorId}, ${windowStart}, ${windowEnd})
      `,
    );

    const slots = computeOpenSlots({
      timezone: hospitalTz,
      from,
      to,
      now: new Date(),
      durationMinutes: doctor.durationMinutes,
      intervalMinutes: doctor.slotIntervalMinutes,
      bufferMinutes: doctor.bufferMinutes,
      minNoticeMinutes: doctor.minNoticeMinutes,
      weekly: doctor.workingHours.map((w) => ({
        weekday: w.weekday,
        startMinute: w.startMinute,
        endMinute: w.endMinute,
      })),
      exceptions: doctor.dateOverrides.map((o) => ({
        date: o.date.toISOString().slice(0, 10),
        startMinute: o.startMinute,
        endMinute: o.endMinute,
        unavailable: o.unavailable,
      })),
      busy: busy.map((b) => ({ start: b.startUtc, end: b.endUtc })),
    });

    const displayTz = viewerTimezone ?? hospitalTz;
    return {
      hospitalTimezone: hospitalTz,
      displayTimezone: displayTz,
      slots: slots.map((s) => ({
        startUtc: s.start.toISOString(),
        endUtc: s.end.toISOString(),
        localStart: formatInZone(s.start, displayTz),
        localEnd: formatInZone(s.end, displayTz),
      })),
    };
  }
}
