import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DAY_MS, MAX_RANGE_DAYS } from './slots.constants';
import { computeOpenSlots, formatInZone, isValidTimeZone, zonedToUtc } from './slot-math';

@Injectable()
export class SlotsService {
  constructor(private readonly prisma: PrismaService) {}

  // Public lookup of a doctor's internal id by slug. Hospitals that are not active are not visible.
  async doctorIdFromSlug(slug: string): Promise<string> {
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({ where: { slug, active: true }, select: { id: true } }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');
    return doctor.id;
  }

  // Days in the next `days` days (clinic time, starting today) that have at least one open slot.
  // The patient calendar uses this, so only bookable days can be picked.
  async getAvailableDates(doctorId: string, days: number) {
    const doctor = await this.prisma.withTenant({ role: 'public' }, (tx) =>
      tx.doctor.findUnique({ where: { id: doctorId }, select: { hospital: { select: { timezone: true } } } }),
    );
    if (!doctor) throw new NotFoundException('Doctor not found');

    const tz = doctor.hospital.timezone;
    const from = formatInZone(new Date(), tz).slice(0, 10);
    const to = new Date(Date.parse(`${from}T00:00:00Z`) + (days - 1) * DAY_MS).toISOString().slice(0, 10);
    const { slots } = await this.getOpenSlots(doctorId, from, to);

    // Group by clinic-local day, the same day the slot list uses.
    const dates = [...new Set(slots.map((s) => formatInZone(new Date(s.startUtc), tz).slice(0, 10)))].sort();
    return { timezone: tz, dates };
  }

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
        where: { id: doctorId, active: true },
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
