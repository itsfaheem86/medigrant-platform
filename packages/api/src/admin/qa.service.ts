import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
import { QaDto } from './dto/qa.dto';

// Hospital Q&A. Platform-wide entries (hospitalId NULL) belong to the owner and are not listed here.
@Injectable()
export class QaService {
  constructor(private readonly prisma: PrismaService) {}

  private ctx(user: AuthUser) {
    return { role: 'staff' as const, hospitalId: user.hospitalId! };
  }

  list(user: AuthUser) {
    return this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.qaEntry.findMany({
        where: { hospitalId: user.hospitalId! },
        orderBy: { createdAt: 'asc' },
        select: { id: true, question: true, answer: true, createdAt: true },
      }),
    );
  }

  create(user: AuthUser, dto: QaDto) {
    return this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.qaEntry.create({
        data: { hospitalId: user.hospitalId!, question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      }),
    );
  }

  async update(user: AuthUser, id: string, dto: QaDto) {
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: user.hospitalId! }, select: { id: true } });
      if (!existing) throw new NotFoundException('Q&A entry not found');
      return tx.qaEntry.update({
        where: { id },
        data: { question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      });
    });
  }

  async remove(user: AuthUser, id: string) {
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: user.hospitalId! }, select: { id: true } });
      if (!existing) throw new NotFoundException('Q&A entry not found');
      await tx.qaEntry.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
