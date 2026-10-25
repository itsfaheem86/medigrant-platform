import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { QaDto } from '../admin/dto/qa.dto';

// Owner-only operations. Every call runs in the owner context, which sees all hospitals.
@Injectable()
export class PlatformService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly owner = { role: 'owner' as const };

  hospitals() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.hospital.findMany({
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          timezone: true,
          createdAt: true,
          subscription: { select: { status: true, plan: { select: { code: true, name: true } } } },
          _count: { select: { doctors: true } },
        },
      }),
    );
  }

  async setHospitalStatus(id: string, status: 'active' | 'suspended') {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const hospital = await tx.hospital.findUnique({ where: { id }, select: { id: true } });
      if (!hospital) throw new NotFoundException('Hospital not found');
      return tx.hospital.update({ where: { id }, data: { status }, select: { id: true, status: true } });
    });
  }

  plans() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.plan.findMany({ orderBy: { priceCents: 'asc' } }),
    );
  }

  // Monthly recurring revenue from active Pro subscriptions, in cents.
  revenue() {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const pro = await tx.plan.findUniqueOrThrow({ where: { code: 'pro' } });
      const activeProCount = await tx.subscription.count({ where: { planId: pro.id, status: 'active' } });
      return {
        currency: 'usd',
        activeProSubscriptions: activeProCount,
        monthlyRecurringCents: activeProCount * pro.priceCents,
      };
    });
  }

  qaList() {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.qaEntry.findMany({
        where: { hospitalId: null },
        orderBy: { createdAt: 'asc' },
        select: { id: true, question: true, answer: true },
      }),
    );
  }

  qaCreate(dto: QaDto) {
    return this.prisma.withTenant(this.owner, (tx) =>
      tx.qaEntry.create({
        data: { hospitalId: null, question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      }),
    );
  }

  async qaUpdate(id: string, dto: QaDto) {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: null }, select: { id: true } });
      if (!existing) throw new NotFoundException('Platform Q&A entry not found');
      return tx.qaEntry.update({
        where: { id },
        data: { question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      });
    });
  }

  async qaDelete(id: string) {
    return this.prisma.withTenant(this.owner, async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: null }, select: { id: true } });
      if (!existing) throw new NotFoundException('Platform Q&A entry not found');
      await tx.qaEntry.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
