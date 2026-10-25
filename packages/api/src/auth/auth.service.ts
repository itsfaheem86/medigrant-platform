import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isValidTimeZone } from '../slots/slot-math';
import { AuthUser } from '../tenant/tenant';
import { LoginDto } from './dto/login.dto';
import { RegisterHospitalDto } from './dto/register-hospital.dto';

type StaffLoginRow = {
  id: string;
  hospitalId: string | null;
  role: AuthUser['role'];
  name: string;
  passwordHash: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto) {
    // staff_login_lookup is SECURITY DEFINER, so it works before any tenant context exists.
    const [staff] = await this.prisma.$queryRaw<StaffLoginRow[]>`SELECT * FROM staff_login_lookup(${dto.email})`;
    const valid = staff ? await bcrypt.compare(dto.password, staff.passwordHash) : false;
    if (!staff || !valid) throw new UnauthorizedException('Invalid email or password');

    if (staff.role !== 'owner') {
      const hospital = await this.prisma.withTenant(
        { role: 'staff', hospitalId: staff.hospitalId },
        (tx) => tx.hospital.findUnique({ where: { id: staff.hospitalId! }, select: { status: true } }),
      );
      if (!hospital || hospital.status !== 'active') {
        throw new ForbiddenException('This hospital is not active');
      }
    }

    const user: AuthUser = { sub: staff.id, role: staff.role, hospitalId: staff.hospitalId };
    const token = await this.jwt.signAsync(user);
    return { token, user: { id: staff.id, name: staff.name, role: staff.role, hospitalId: staff.hospitalId } };
  }

  // Free plan only for now. Pro needs Stripe checkout, which is built in the billing step.
  async registerHospital(dto: RegisterHospitalDto) {
    if (dto.plan === 'pro') {
      throw new BadRequestException('Pro signup needs Stripe checkout. It is built in the billing step.');
    }
    if (!isValidTimeZone(dto.timezone)) {
      throw new BadRequestException(`Unknown timezone: ${dto.timezone}`);
    }

    const plan = await this.prisma.plan.findUniqueOrThrow({ where: { code: 'free' } });
    const hospitalId = randomUUID();
    const publicKey = `pk_${randomBytes(16).toString('hex')}`;
    const passwordHash = await bcrypt.hash(dto.password, 12);

    try {
      await this.prisma.withTenant({ role: 'registration', hospitalId }, async (tx) => {
        await tx.hospital.create({
          data: {
            id: hospitalId,
            name: dto.hospitalName,
            slug: dto.slug,
            address: dto.address,
            timezone: dto.timezone,
            status: 'active',
            publicKey,
            allowedOrigins: [],
          },
        });
        await tx.staff.create({
          data: {
            hospitalId,
            role: 'hospital_admin',
            name: dto.adminName,
            email: dto.adminEmail,
            passwordHash,
          },
        });
        // createMany because the registration policy is INSERT-only, and create() needs RETURNING.
        await tx.subscription.createMany({ data: [{ hospitalId, planId: plan.id, status: 'active' }] });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That slug or admin email is already in use');
      }
      throw error;
    }

    return { hospitalId, slug: dto.slug };
  }
}
