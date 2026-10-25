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
import { BillingService } from '../billing/billing.service';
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
  deactivatedAt: Date | null;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly billing: BillingService,
  ) {}

  async login(dto: LoginDto) {
    // staff_login_lookup is SECURITY DEFINER, so it works before any tenant context exists.
    const [staff] = await this.prisma.$queryRaw<StaffLoginRow[]>`SELECT * FROM staff_login_lookup(${dto.email})`;
    const valid = staff ? await bcrypt.compare(dto.password, staff.passwordHash) : false;
    if (!staff || !valid) throw new UnauthorizedException('Invalid email or password');
    if (staff.deactivatedAt) throw new ForbiddenException('This account has been deactivated. Ask your hospital admin.');

    if (staff.role !== 'owner') {
      const hospital = await this.prisma.withTenant(
        { role: 'staff', hospitalId: staff.hospitalId },
        (tx) => tx.hospital.findUnique({ where: { id: staff.hospitalId! }, select: { status: true } }),
      );
      if (!hospital || hospital.status !== 'active') {
        throw new ForbiddenException('This hospital is not active yet. Complete payment or contact Medigrant.');
      }
    }

    const user: AuthUser = { sub: staff.id, role: staff.role, hospitalId: staff.hospitalId };
    const token = await this.jwt.signAsync(user);
    return { token, user: { id: staff.id, name: staff.name, role: staff.role, hospitalId: staff.hospitalId } };
  }

  // Who is signed in, and the doctor record if they are a doctor, so the UI can open their own schedule.
  async me(user: AuthUser) {
    const doctor =
      user.role === 'doctor' && user.hospitalId
        ? await this.prisma.withTenant({ role: 'staff', hospitalId: user.hospitalId }, (tx) =>
            tx.doctor.findFirst({ where: { staffId: user.sub }, select: { id: true } }),
          )
        : null;
    return { id: user.sub, role: user.role, hospitalId: user.hospitalId, doctorId: doctor?.id ?? null };
  }

  // Free signups are active at once. Pro signups stay pending until the Stripe webhook confirms payment.
  async registerHospital(dto: RegisterHospitalDto) {
    if (!isValidTimeZone(dto.timezone)) {
      throw new BadRequestException(`Unknown timezone: ${dto.timezone}`);
    }
    // Check Stripe before creating anything, so a Pro signup cannot leave a pending hospital with no payment link.
    if (dto.plan === 'pro') this.billing.ensureConfigured();

    const plan = await this.prisma.plan.findUniqueOrThrow({ where: { code: dto.plan } });
    const isPro = dto.plan === 'pro';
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
            status: isPro ? 'pending' : 'active',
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
        await tx.subscription.createMany({
          data: [{ hospitalId, planId: plan.id, status: isPro ? 'incomplete' : 'active' }],
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That slug or admin email is already in use');
      }
      throw error;
    }

    if (!isPro) return { hospitalId, slug: dto.slug };

    const checkoutUrl = await this.billing.createProCheckoutUrl({
      hospitalId,
      adminEmail: dto.adminEmail,
      stripeCustomerId: null,
    });
    return { hospitalId, slug: dto.slug, checkoutUrl };
  }
}
