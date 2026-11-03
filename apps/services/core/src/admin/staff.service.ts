import { revokeStaffSessions } from '../access/access-outbox';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { assertCanAddDoctor } from '../billing/plan-limits';
import { newDoctorSlug } from '../doctors/slug';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuthUser } from '../tenant/tenant';
import {
  CreateStaffDto,
  DateOverrideDto,
  SpecialtiesDto,
  UpdateDoctorDto,
  WorkingHoursDto,
} from './dto/staff.dto';

type Tx = Prisma.TransactionClient;

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private hospitalCtx(user: AuthUser) {
    return { role: 'staff' as const, hospitalId: user.hospitalId! };
  }

  list(user: AuthUser) {
    return this.prisma.withTenant(this.hospitalCtx(user), (tx) =>
      tx.staff.findMany({
        where: { hospitalId: user.hospitalId! },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
          deactivatedAt: true,
          doctor: { select: { id: true, displayName: true } },
        },
      }),
    );
  }

  // Deactivate or reactivate a person. Their history stays. A deactivated person cannot sign in, and a deactivated
  // doctor is hidden from patients. The guard checks the row on every request, so an open session ends too.
  async setActive(user: AuthUser, staffId: string, active: boolean) {
    if (staffId === user.sub) throw new ForbiddenException('You cannot deactivate your own account');
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const staff = await tx.staff.findFirst({
        where: { id: staffId, hospitalId: user.hospitalId! },
        select: { id: true, role: true, deactivatedAt: true, doctor: { select: { id: true } } },
      });
      if (!staff) throw new NotFoundException('Person not found');

      if (!active && staff.role === 'hospital_admin') {
        const otherAdmins = await tx.staff.count({
          where: { hospitalId: user.hospitalId!, role: 'hospital_admin', deactivatedAt: null, NOT: { id: staffId } },
        });
        if (otherAdmins === 0) throw new ConflictException('Keep at least one active hospital admin');
      }
      if (!active && staff.doctor) {
        const upcoming = await tx.booking.count({
          where: { doctorId: staff.doctor.id, status: 'confirmed', startUtc: { gte: new Date() } },
        });
        if (upcoming > 0) {
          throw new ConflictException(`This doctor has ${upcoming} upcoming booking(s). Move or cancel them first.`);
        }
      }

      await tx.staff.update({ where: { id: staffId }, data: { deactivatedAt: active ? null : new Date() } });
      // Their sessions in the payments service stop working as well, not only at the next request here.
      if (!active) await revokeStaffSessions(tx, staffId);
      if (staff.doctor) await tx.doctor.update({ where: { id: staff.doctor.id }, data: { active } });
      return { id: staffId, active };
    });
  }

  async createStaff(user: AuthUser, dto: CreateStaffDto) {
    const hospitalId = user.hospitalId!;
    const passwordHash = await bcrypt.hash(dto.password, 12);
    try {
      return await this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
        // Doctors count against the plan limit, checked in the same transaction as the insert.
        if (dto.role === 'doctor') await assertCanAddDoctor(tx, hospitalId);

        const staff = await tx.staff.create({
          data: { hospitalId, role: dto.role, name: dto.name, email: dto.email, passwordHash },
          select: { id: true, name: true, email: true, role: true },
        });
        if (dto.role === 'doctor') {
          await tx.doctor.create({
            data: {
              hospitalId,
              staffId: staff.id,
              displayName: dto.displayName ?? dto.name,
              slug: newDoctorSlug(dto.displayName ?? dto.name),
            },
          });
        }
        return staff;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That email is already in use');
      }
      throw error;
    }
  }

  // Hospital admins can edit any doctor in their hospital. A doctor can edit only their own record.
  private async loadEditableDoctor(tx: Tx, user: AuthUser, doctorId: string) {
    const doctor = await tx.doctor.findFirst({ where: { id: doctorId, hospitalId: user.hospitalId! } });
    if (!doctor) throw new NotFoundException('Doctor not found');
    if (user.role === 'doctor' && doctor.staffId !== user.sub) {
      throw new ForbiddenException('Doctors can only change their own schedule');
    }
    return doctor;
  }

  // Settings, weekly hours, date overrides and specialties, for the schedule editor.
  getDoctor(user: AuthUser, doctorId: string) {
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      await this.loadEditableDoctor(tx, user, doctorId);
      const { photoKey, ...doctor } = await tx.doctor.findUniqueOrThrow({
        where: { id: doctorId },
        select: {
          id: true,
          displayName: true,
          slug: true,
          photoKey: true,
          slotIntervalMinutes: true,
          durationMinutes: true,
          bufferMinutes: true,
          offersInPerson: true,
          offersVideo: true,
          minNoticeMinutes: true,
          feeCents: true,
          hospital: { select: { currency: true } },
          workingHours: {
            orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
            select: { weekday: true, startMinute: true, endMinute: true },
          },
          dateOverrides: {
            orderBy: { date: 'asc' },
            select: { id: true, date: true, unavailable: true, startMinute: true, endMinute: true },
          },
          specialties: { select: { specialty: { select: { id: true, name: true } } } },
        },
      });
      return { ...doctor, photoUrl: this.storage.publicUrl(photoKey) };
    });
  }

  // Step 1 of a photo upload: a presigned POST for the browser to send the file to S3.
  presignPhoto(user: AuthUser, doctorId: string, contentType: string) {
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      await this.loadEditableDoctor(tx, user, doctorId);
      return this.storage.presignPhotoUpload(doctorId, contentType);
    });
  }

  // Step 2: after the browser's upload succeeds, check the object and make it the doctor's photo.
  async confirmPhoto(user: AuthUser, doctorId: string, key: string) {
    const previousKey = await this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const doctor = await this.loadEditableDoctor(tx, user, doctorId);
      return doctor.photoKey;
    });
    await this.storage.verifyPhotoObject(doctorId, key);

    await this.prisma.withTenant(this.hospitalCtx(user), (tx) =>
      tx.doctor.update({ where: { id: doctorId }, data: { photoKey: key } }),
    );
    if (previousKey && previousKey !== key) await this.storage.deletePhoto(previousKey);
    return { photoUrl: this.storage.publicUrl(key) };
  }

  async removePhoto(user: AuthUser, doctorId: string) {
    const previousKey = await this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const doctor = await this.loadEditableDoctor(tx, user, doctorId);
      await tx.doctor.update({ where: { id: doctorId }, data: { photoKey: null } });
      return doctor.photoKey;
    });
    await this.storage.deletePhoto(previousKey);
    return { photoUrl: null };
  }

  // Slug availability for the editor. Checked across all hospitals, so a slug in use anywhere is refused.
  async slugAvailable(user: AuthUser, slug: string, doctorId?: string) {
    const rows = await this.prisma.withTenant(this.hospitalCtx(user), (tx) =>
      tx.$queryRaw<{ taken: boolean }[]>`SELECT doctor_slug_taken(${slug}, ${doctorId ?? null}) AS taken`,
    );
    return { available: !rows[0].taken };
  }

  updateDoctor(user: AuthUser, doctorId: string, dto: UpdateDoctorDto) {
    return this.prisma
      .withTenant(this.hospitalCtx(user), async (tx) => {
        await this.loadEditableDoctor(tx, user, doctorId);
        const current = await tx.doctor.findUniqueOrThrow({ where: { id: doctorId }, select: { offersInPerson: true, offersVideo: true } });
        const inPerson = dto.offersInPerson ?? current.offersInPerson;
        const video = dto.offersVideo ?? current.offersVideo;
        if (!inPerson && !video) throw new BadRequestException('A doctor must offer in-person or video visits, or both');
        // The hospital sets what a visit costs. A doctor edits their own schedule, not their fee.
        if (dto.feeCents !== undefined && user.role === 'doctor') {
          throw new ForbiddenException('Only an admin or manager can change the consultation fee');
        }
        if (dto.slug !== undefined) {
          const [row] = await tx.$queryRaw<{ taken: boolean }[]>`SELECT doctor_slug_taken(${dto.slug}, ${doctorId}) AS taken`;
          if (row.taken) throw new ConflictException('That profile link is already in use. Try another.');
        }
        return tx.doctor.update({
          where: { id: doctorId },
          data: dto,
          select: {
            id: true,
            displayName: true,
            slug: true,
            slotIntervalMinutes: true,
            durationMinutes: true,
            bufferMinutes: true,
            minNoticeMinutes: true,
            feeCents: true,
            offersInPerson: true,
            offersVideo: true,
          },
        });
      })
      .catch((error) => {
        // The unique constraint is the final check, in case two edits race past the lookup.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw new ConflictException('That profile link is already in use. Try another.');
        }
        throw error;
      });
  }

  // Replaces the whole weekly schedule.
  setWorkingHours(user: AuthUser, doctorId: string, dto: WorkingHoursDto) {
    for (const w of dto.windows) {
      if (w.startMinute >= w.endMinute) {
        throw new BadRequestException('Each working window must end after it starts');
      }
    }
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const doctor = await this.loadEditableDoctor(tx, user, doctorId);
      await tx.workingHours.deleteMany({ where: { doctorId: doctor.id } });
      if (dto.windows.length > 0) {
        await tx.workingHours.createMany({
          data: dto.windows.map((w) => ({
            hospitalId: user.hospitalId!,
            doctorId: doctor.id,
            weekday: w.weekday,
            startMinute: w.startMinute,
            endMinute: w.endMinute,
          })),
        });
      }
      return tx.workingHours.findMany({
        where: { doctorId: doctor.id },
        orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
        select: { weekday: true, startMinute: true, endMinute: true },
      });
    }).catch((error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException('Two working windows start at the same minute on the same day');
      }
      throw error;
    });
  }

  setSpecialties(user: AuthUser, doctorId: string, dto: SpecialtiesDto) {
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const doctor = await this.loadEditableDoctor(tx, user, doctorId);
      const unique = [...new Set(dto.specialtyIds)];
      const found = await tx.specialty.count({ where: { id: { in: unique } } });
      if (found !== unique.length) throw new BadRequestException('One or more specialties do not exist');

      await tx.doctorSpecialty.deleteMany({ where: { doctorId: doctor.id } });
      if (unique.length > 0) {
        await tx.doctorSpecialty.createMany({
          data: unique.map((specialtyId) => ({ doctorId: doctor.id, specialtyId, hospitalId: user.hospitalId! })),
        });
      }
      return { doctorId: doctor.id, specialtyIds: unique };
    });
  }

  addDateOverride(user: AuthUser, doctorId: string, dto: DateOverrideDto) {
    if (!dto.unavailable && (dto.startMinute === undefined || dto.endMinute === undefined)) {
      throw new BadRequestException('Special hours need a start and end minute');
    }
    if (dto.startMinute !== undefined && dto.endMinute !== undefined && dto.startMinute >= dto.endMinute) {
      throw new BadRequestException('The override must end after it starts');
    }
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const doctor = await this.loadEditableDoctor(tx, user, doctorId);
      return tx.dateOverride.create({
        data: {
          hospitalId: user.hospitalId!,
          doctorId: doctor.id,
          date: new Date(`${dto.date}T00:00:00Z`),
          unavailable: dto.unavailable,
          startMinute: dto.startMinute ?? null,
          endMinute: dto.endMinute ?? null,
        },
        select: { id: true, date: true, unavailable: true, startMinute: true, endMinute: true },
      });
    });
  }

  deleteDateOverride(user: AuthUser, overrideId: string) {
    return this.prisma.withTenant(this.hospitalCtx(user), async (tx) => {
      const override = await tx.dateOverride.findFirst({ where: { id: overrideId, hospitalId: user.hospitalId! } });
      if (!override) throw new NotFoundException('Override not found');
      await this.loadEditableDoctor(tx, user, override.doctorId);
      await tx.dateOverride.delete({ where: { id: overrideId } });
      return { deleted: true };
    });
  }
}
