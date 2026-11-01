import { Injectable, NotFoundException } from '@nestjs/common';
import { EmbeddingService, toVectorLiteral } from '../embeddings/embedding.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
import { QaDto } from './dto/qa.dto';

// The text that is embedded for one entry. The question carries most of the meaning, so it is included with the answer.
const embeddingText = (question: string, answer: string) => `${question}\n${answer}`;

// Hospital Q&A. Platform-wide entries (hospitalId NULL) belong to the owner and are not listed here.
// Each saved entry is embedded for retrieval. An entry is still saved if the embedding fails: it is then embedded by
// reindex, and until then the assistant still gets it through the fallback.
@Injectable()
export class QaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingService,
  ) {}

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

  async create(user: AuthUser, dto: QaDto) {
    const vector = await this.embeddings.embed(embeddingText(dto.question, dto.answer));
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const entry = await tx.qaEntry.create({
        data: { hospitalId: user.hospitalId!, question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      });
      await this.storeVector(tx, entry.id, vector);
      return entry;
    });
  }

  async update(user: AuthUser, id: string, dto: QaDto) {
    const vector = await this.embeddings.embed(embeddingText(dto.question, dto.answer));
    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const existing = await tx.qaEntry.findFirst({ where: { id, hospitalId: user.hospitalId! }, select: { id: true } });
      if (!existing) throw new NotFoundException('Q&A entry not found');
      const entry = await tx.qaEntry.update({
        where: { id },
        data: { question: dto.question, answer: dto.answer },
        select: { id: true, question: true, answer: true },
      });
      await this.storeVector(tx, id, vector);
      return entry;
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

  // Embeds the hospital's entries that have no embedding yet. Returns how many were embedded. Safe to run again.
  async reindex(user: AuthUser) {
    // Raw SQL, because Prisma cannot filter on the vector column.
    const pending = await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.$queryRaw<{ id: string; question: string; answer: string }[]>`
        SELECT id, question, answer FROM "QaEntry" WHERE "hospitalId" = ${user.hospitalId!} AND "embedding" IS NULL
      `,
    );
    let embedded = 0;
    for (const entry of pending) {
      const vector = await this.embeddings.embed(embeddingText(entry.question, entry.answer));
      if (!vector) continue;
      await this.prisma.withTenant(this.ctx(user), (tx) => this.storeVector(tx, entry.id, vector));
      embedded += 1;
    }
    return { pending: pending.length, embedded };
  }

  // Writes the vector with raw SQL, since Prisma cannot write the pgvector type.
  private async storeVector(tx: { $executeRaw: PrismaService['$executeRaw'] }, id: string, vector: number[] | null) {
    if (!vector) return;
    await tx.$executeRaw`UPDATE "QaEntry" SET "embedding" = ${toVectorLiteral(vector)}::vector, "embeddedAt" = now() WHERE id = ${id}`;
  }
}
