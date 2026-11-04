import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { isValidTimeZone } from '../slots/slot-math';
import { StorageService } from '../storage/storage.service';
import { AuthUser } from '../tenant/tenant';
import { UpdateHospitalDto } from './dto/hospital.dto';

const PROFILE_SELECT = {
  id: true,
  name: true,
  slug: true,
  address: true,
  timezone: true,
  logoKey: true,
  currency: true,
  cardPaymentsEnabled: true,
  publicKey: true,
  allowedOrigins: true,
} as const;

// The hospital's own profile: name, address and logo. Only the hospital admin may change it (the controller checks
// the role). The row is the tenant itself, so the staff context limits every query to the signed-in hospital.
@Injectable()
export class HospitalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private ctx(user: AuthUser) {
    return { role: 'staff' as const, hospitalId: user.hospitalId! };
  }

  private view(hospital: { logoKey: string | null } & Record<string, unknown>) {
    const { logoKey, ...rest } = hospital;
    return { ...rest, logoUrl: this.storage.publicUrl(logoKey) };
  }

  async get(user: AuthUser) {
    const hospital = await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.hospital.findUniqueOrThrow({ where: { id: user.hospitalId! }, select: PROFILE_SELECT }),
    );
    return this.view(hospital);
  }

  async update(user: AuthUser, dto: UpdateHospitalDto) {
    if (dto.timezone !== undefined && !isValidTimeZone(dto.timezone)) {
      throw new BadRequestException(`Unknown timezone: ${dto.timezone}`);
    }
    const hospital = await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.hospital.update({
        where: { id: user.hospitalId! },
        data: {
          name: dto.name,
          ...(dto.address !== undefined ? { address: dto.address.trim() || null } : {}),
          ...(dto.timezone !== undefined ? { timezone: dto.timezone } : {}),
          ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
          // Origins are compared in lower case, so the saved list is lower case too.
          ...(dto.allowedOrigins !== undefined
            ? { allowedOrigins: [...new Set(dto.allowedOrigins.map((o) => o.trim().toLowerCase()))] }
            : {}),
        },
        select: PROFILE_SELECT,
      }),
    );
    return this.view(hospital);
  }

  presignLogo(user: AuthUser, contentType: string) {
    return this.storage.presignImageUpload(this.storage.logoKeyPrefix(user.hospitalId!), contentType);
  }

  // Step 2 of a logo upload: check the object, make it the logo, and delete the one it replaces.
  async confirmLogo(user: AuthUser, key: string) {
    const previousKey = await this.currentLogoKey(user);
    await this.storage.verifyImageObject(this.storage.logoKeyPrefix(user.hospitalId!), key);
    await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.hospital.update({ where: { id: user.hospitalId! }, data: { logoKey: key } }),
    );
    if (previousKey && previousKey !== key) await this.storage.deletePhoto(previousKey);
    return { logoUrl: this.storage.publicUrl(key) };
  }

  async removeLogo(user: AuthUser) {
    const previousKey = await this.currentLogoKey(user);
    await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.hospital.update({ where: { id: user.hospitalId! }, data: { logoKey: null } }),
    );
    await this.storage.deletePhoto(previousKey);
    return { logoUrl: null };
  }

  private async currentLogoKey(user: AuthUser): Promise<string | null> {
    const hospital = await this.prisma.withTenant(this.ctx(user), (tx) =>
      tx.hospital.findUniqueOrThrow({ where: { id: user.hospitalId! }, select: { logoKey: true } }),
    );
    return hospital.logoKey;
  }
}
