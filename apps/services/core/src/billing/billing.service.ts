import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';

// The plan this hospital is on, as this service knows it. Payment details (invoices, the card on file, the renewal date,
// cancelling) live in the payments service. The admin app calls that service directly for them.
@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  async currentPlan(user: AuthUser) {
    const hospitalId = user.hospitalId!;
    const [subscription, doctorCount] = await this.prisma.withTenant({ role: 'staff', hospitalId }, (tx) =>
      Promise.all([
        tx.subscription.findUniqueOrThrow({ where: { hospitalId }, include: { plan: true } }),
        tx.doctor.count({ where: { hospitalId } }),
      ]),
    );
    return {
      plan: subscription.plan.code,
      status: subscription.status,
      maxDoctors: subscription.plan.maxDoctors,
      doctorCount,
      chatbotEmbed: subscription.plan.chatbotEmbed,
    };
  }
}
