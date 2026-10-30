import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuthUser } from '../tenant/tenant';
import { VideoService } from '../video/video.service';

// Visit notes after a visit, and the call that leads to it. A doctor writes the note and attaches photos or PDFs.
// The patient and the hospital's staff can read the note. Only the booking's own doctor can write it.
@Injectable()
export class VisitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly video: VideoService,
  ) {}

  private staffCtx(user: AuthUser) {
    return { role: 'staff' as const, hospitalId: user.hospitalId! };
  }

  // The doctor record of a signed-in doctor, or undefined for other roles.
  private async ownDoctorId(user: AuthUser): Promise<string | null | undefined> {
    if (user.role !== 'doctor') return undefined;
    const doctor = await this.prisma.withTenant(this.staffCtx(user), (tx) =>
      tx.doctor.findFirst({ where: { staffId: user.sub, hospitalId: user.hospitalId! }, select: { id: true } }),
    );
    return doctor?.id ?? null;
  }

  // The booking, if the signed-in person may act on it. A doctor may act only on their own bookings.
  private async bookingForStaff(user: AuthUser, bookingId: string, forWrite: boolean) {
    const ownId = await this.ownDoctorId(user);
    const booking = await this.prisma.withTenant(this.staffCtx(user), (tx) =>
      tx.booking.findFirst({
        where: { id: bookingId, hospitalId: user.hospitalId! },
        select: {
          id: true,
          doctorId: true,
          visitType: true,
          status: true,
          videoRoom: true,
          videoAcceptedAt: true,
        },
      }),
    );
    if (!booking) throw new NotFoundException('Booking not found');
    if (forWrite && ownId !== undefined && booking.doctorId !== ownId) {
      throw new ForbiddenException('Doctors can only change notes for their own bookings');
    }
    return booking;
  }

  // The call for a doctor. Any confirmed video visit of their own: the doctor can open the room first, and the patient
  // joins afterwards, once they have asked and the doctor has accepted.
  async doctorSession(user: AuthUser, bookingId: string) {
    const booking = await this.bookingForStaff(user, bookingId, true);
    return this.callSession(booking, false);
  }

  // The call for the patient, through their account. Their own booking only.
  async patientSession(patientId: string, bookingId: string) {
    const booking = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.booking.findFirst({
        where: { id: bookingId, patientId },
        select: { id: true, doctorId: true, visitType: true, status: true, videoRoom: true, videoAcceptedAt: true },
      }),
    );
    if (!booking) throw new NotFoundException('Booking not found');
    return this.callSession(booking, true);
  }

  // needsAcceptance: the patient must have been let in by the doctor. The doctor does not need that to open the room.
  private callSession(
    booking: { visitType: string; status: string; videoRoom: string | null; videoAcceptedAt: Date | null },
    needsAcceptance: boolean,
  ) {
    if (booking.visitType !== 'video') throw new BadRequestException('This is not a video visit');
    if (booking.status !== 'confirmed') throw new BadRequestException('This visit is not confirmed');
    if (!booking.videoRoom) throw new BadRequestException('This visit has no call room');
    if (needsAcceptance && !booking.videoAcceptedAt) throw new BadRequestException('The call has not been accepted yet');
    return this.video.session(booking.videoRoom);
  }

  // The note and its attachments. Readable by staff of the hospital, the doctor, and the patient through patientNote.
  async getNote(user: AuthUser, bookingId: string) {
    await this.bookingForStaff(user, bookingId, false);
    const note = await this.prisma.withTenant(this.staffCtx(user), (tx) =>
      tx.visitNote.findUnique({ where: { bookingId }, include: { attachments: { orderBy: { createdAt: 'asc' } } } }),
    );
    return this.view(note);
  }

  async patientNote(patientId: string, bookingId: string) {
    const booking = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.booking.findFirst({ where: { id: bookingId, patientId }, select: { id: true } }),
    );
    if (!booking) throw new NotFoundException('Booking not found');
    const note = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.visitNote.findUnique({ where: { bookingId }, include: { attachments: { orderBy: { createdAt: 'asc' } } } }),
    );
    return this.view(note);
  }

  // Each attachment gets a short-lived link, made now, so the file is only reachable by someone who has just opened
  // the note.
  private async view(note: { text: string; attachments: { id: string; filename: string; contentType: string; storageKey: string }[] } | null) {
    const attachments = await Promise.all(
      (note?.attachments ?? []).map(async (a) => ({
        id: a.id,
        filename: a.filename,
        contentType: a.contentType,
        url: await this.storage.signedDownloadUrl(a.storageKey, a.filename),
      })),
    );
    return { text: note?.text ?? '', attachments };
  }

  // The doctor's note text. Saving an empty note keeps any attachments.
  async saveNote(user: AuthUser, bookingId: string, text: string) {
    const booking = await this.bookingForStaff(user, bookingId, true);
    const note = await this.prisma.withTenant(this.staffCtx(user), (tx) =>
      tx.visitNote.upsert({
        where: { bookingId: booking.id },
        create: { hospitalId: user.hospitalId!, bookingId: booking.id, text },
        update: { text },
        include: { attachments: { orderBy: { createdAt: 'asc' } } },
      }),
    );
    return this.view(note);
  }

  // Step 1 of an attachment: a presigned POST for the browser to send the file to S3.
  async presignAttachment(user: AuthUser, bookingId: string, contentType: string) {
    await this.bookingForStaff(user, bookingId, true);
    return this.storage.presignAttachmentUpload(this.storage.attachmentKeyPrefix(bookingId), contentType);
  }

  // Step 2: after the upload, check the file and attach it to the note.
  async confirmAttachment(user: AuthUser, bookingId: string, key: string, filename: string) {
    const booking = await this.bookingForStaff(user, bookingId, true);
    await this.storage.verifyAttachmentObject(this.storage.attachmentKeyPrefix(bookingId), key);
    const contentType = await this.storage.contentTypeOf(key);
    const sizeBytes = await this.storage.sizeOf(key);
    const safeName = filename.replace(/[\\/]/g, '_').slice(0, 200) || 'attachment';

    await this.prisma.withTenant(this.staffCtx(user), async (tx) => {
      const note = await tx.visitNote.upsert({
        where: { bookingId: booking.id },
        create: { hospitalId: user.hospitalId!, bookingId: booking.id, text: '' },
        update: {},
      });
      await tx.visitAttachment.create({
        data: { hospitalId: user.hospitalId!, noteId: note.id, storageKey: key, filename: safeName, contentType, sizeBytes },
      });
    });
    return this.getNote(user, bookingId);
  }

  // Removes one attachment from the note, and the file from storage.
  async removeAttachment(user: AuthUser, bookingId: string, attachmentId: string) {
    await this.bookingForStaff(user, bookingId, true);
    const removed = await this.prisma.withTenant(this.staffCtx(user), async (tx) => {
      const attachment = await tx.visitAttachment.findFirst({
        where: { id: attachmentId, note: { bookingId } },
        select: { id: true, storageKey: true },
      });
      if (!attachment) throw new NotFoundException('Attachment not found');
      await tx.visitAttachment.delete({ where: { id: attachment.id } });
      return attachment.storageKey;
    });
    await this.storage.deletePhoto(removed);
    return this.getNote(user, bookingId);
  }
}
