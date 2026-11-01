import { revokeStaffSessions } from '../access/access-outbox';
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../tenant/tenant';
import { isValidTimeZone } from '../slots/slot-math';
import { UpdateProfileDto } from './dto/profile.dto';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  private ctx(user: AuthUser) {
    // The owner has no hospital, so the owner context is used for the owner's own row.
    return user.role === 'owner' ? { role: 'owner' as const } : { role: 'staff' as const, hospitalId: user.hospitalId! };
  }

  get(user: AuthUser) {
    return this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.staff.findUniqueOrThrow({
        where: { id: user.sub },
        select: { id: true, name: true, email: true, role: true, timezone: true },
      }),
    );
  }

  async update(user: AuthUser, dto: UpdateProfileDto) {
    if (dto.newPassword && !dto.currentPassword) {
      throw new BadRequestException('Enter your current password to set a new one');
    }
    if (dto.timezone !== undefined && dto.timezone !== '' && !isValidTimeZone(dto.timezone)) {
      throw new BadRequestException(`Unknown timezone: ${dto.timezone}`);
    }

    const passwordHash = dto.newPassword ? await bcrypt.hash(dto.newPassword, 12) : undefined;

    return this.prisma.withTenant(this.ctx(user), async (tx) => {
      const current = await tx.staff.findUniqueOrThrow({ where: { id: user.sub }, select: { passwordHash: true } });
      if (dto.newPassword) {
        const valid = await bcrypt.compare(dto.currentPassword!, current.passwordHash);
        if (!valid) throw new UnauthorizedException('Current password is incorrect');
      }

      // A new password ends sessions issued before it, in the payments service as well.
      if (passwordHash) await revokeStaffSessions(tx, user.sub);
      return tx.staff.update({
        where: { id: user.sub },
        data: {
          ...(dto.name ? { name: dto.name } : {}),
          // An empty timezone goes back to the hospital's.
          ...(dto.timezone !== undefined ? { timezone: dto.timezone || null } : {}),
          ...(passwordHash ? { passwordHash, passwordChangedAt: new Date() } : {}),
        },
        select: { id: true, name: true, email: true, role: true, timezone: true },
      });
    });
  }
}
