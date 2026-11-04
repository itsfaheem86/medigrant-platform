import { queueAccessEvent } from '../access/access-outbox';
import { revokeStaffSessions } from '../access/access-outbox';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { MailerService } from '../mail/mailer.service';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isValidTimeZone } from '../slots/slot-math';
import { AuthUser, tenantFromUser } from '../tenant/tenant';
import { ChoosePlanDto } from './dto/choose-plan.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterHospitalDto } from './dto/register-hospital.dto';

// The setup token links step 1 (hospital created) to step 2 (plan chosen). It is not a login token, and the
// purpose claim keeps it from being used anywhere else.
const SETUP_PURPOSE = 'hospital-setup';
const SETUP_TOKEN_TTL = '2h';
const RESET_TTL_MS = 60 * 60 * 1000;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

type SetupClaims = { purpose: string; hospitalId: string; adminEmail: string; staffId: string };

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
    private readonly mailer: MailerService,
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
        (tx) =>
          tx.hospital.findUnique({
            where: { id: staff.hospitalId! },
            select: { status: true, name: true, slug: true, subscription: { select: { status: true } } },
          }),
      );
      // The password was just checked, so an admin whose hospital has not chosen a plan (or has not paid for Pro)
      // gets a setup token to finish the plan step, instead of a dead end.
      if (hospital?.subscription?.status === 'incomplete' && staff.role === 'hospital_admin') {
        const setupToken = await this.jwt.signAsync(
          { purpose: SETUP_PURPOSE, hospitalId: staff.hospitalId!, adminEmail: dto.email, staffId: staff.id },
          { expiresIn: SETUP_TOKEN_TTL },
        );
        throw new ConflictException({
          code: 'PLAN_REQUIRED',
          message: 'Finish choosing your plan to activate your hospital.',
          setupToken,
          hospitalId: staff.hospitalId,
          hospitalName: hospital.name,
          slug: hospital.slug,
          adminName: staff.name,
          adminEmail: dto.email,
        });
      }
      if (hospital?.status === 'suspended') {
        throw new ForbiddenException('This hospital has been suspended. Contact Medigrant.');
      }
      if (!hospital || hospital.status !== 'active') {
        throw new ForbiddenException('This hospital is waiting for payment. Finish checkout to activate it.');
      }
    }

    const user: AuthUser = { sub: staff.id, role: staff.role, hospitalId: staff.hospitalId };
    const token = await this.jwt.signAsync(user);
    return { token, user: { id: staff.id, name: staff.name, role: staff.role, hospitalId: staff.hospitalId } };
  }

  // Who is signed in, the doctor record if they are a doctor, and the hospital's timezone so the UI can show
  // schedules and bookings in the zone they are kept in.
  async me(user: AuthUser) {
    const doctor =
      user.role === 'doctor' && user.hospitalId
        ? await this.prisma.withTenant({ role: 'staff', hospitalId: user.hospitalId }, (tx) =>
            tx.doctor.findFirst({ where: { staffId: user.sub }, select: { id: true } }),
          )
        : null;
    const staff = user.hospitalId
      ? await this.prisma.withTenant(tenantFromUser(user), (tx) =>
          tx.staff.findUnique({ where: { id: user.sub }, select: { timezone: true, hospital: { select: { timezone: true } } } }),
        )
      : null;
    const hospitalTimezone = staff?.hospital?.timezone ?? null;
    return {
      id: user.sub,
      role: user.role,
      hospitalId: user.hospitalId,
      doctorId: doctor?.id ?? null,
      // The timezone this person sees times in: their own choice, or the hospital's when they have none.
      timezone: staff?.timezone ?? hospitalTimezone,
      hospitalTimezone,
    };
  }

  // Step 1 of sign-up. Creates the hospital and its admin account, both pending until a plan is chosen.
  // Returns a setup token the browser sends back when the admin picks a plan.
  async registerHospital(dto: RegisterHospitalDto) {
    if (!isValidTimeZone(dto.timezone)) {
      throw new BadRequestException(`Unknown timezone: ${dto.timezone}`);
    }

    // Subscription starts on the free plan with status incomplete. choosePlan activates it.
    const freePlan = await this.prisma.plan.findUniqueOrThrow({ where: { code: 'free' } });
    const hospitalId = randomUUID();
    const publicKey = `pk_${randomBytes(16).toString('hex')}`;
    const passwordHash = await bcrypt.hash(dto.password, 12);

    let staffId = '';
    try {
      await this.prisma.withTenant({ role: 'registration', hospitalId }, async (tx) => {
        await tx.hospital.create({
          data: {
            id: hospitalId,
            name: dto.hospitalName,
            slug: dto.slug,
            address: dto.address,
            timezone: dto.timezone,
            status: 'pending',
            publicKey,
            allowedOrigins: [],
          },
        });
        const admin = await tx.staff.create({
          data: {
            hospitalId,
            role: 'hospital_admin',
            name: dto.adminName,
            email: dto.adminEmail,
            passwordHash,
          },
          select: { id: true },
        });
        staffId = admin.id;
        // createMany because the registration policy is INSERT-only, and create() needs RETURNING.
        await tx.subscription.createMany({
          data: [{ hospitalId, planId: freePlan.id, status: 'incomplete' }],
        });
        // The payments service keeps its own subscription record. It creates it from this message, in the same transaction.
        await queueAccessEvent(tx, {
          type: 'access.hospital_registered',
          hospitalId,
          adminEmail: dto.adminEmail,
          at: new Date().toISOString(),
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Prisma names the unique field that clashed, in the error's meta or in its message. Use whichever is there.
        const clash = `${JSON.stringify(error.meta ?? {})} ${error.message}`;
        if (clash.includes('slug')) throw new ConflictException('That profile link is already taken. Choose another.');
        if (clash.includes('email')) {
          throw new ConflictException('An account with this admin email already exists. Sign in, or use another email.');
        }
        throw new ConflictException('That profile link or admin email is already in use.');
      }
      throw error;
    }

    const setupToken = await this.jwt.signAsync(
      { purpose: SETUP_PURPOSE, hospitalId, adminEmail: dto.adminEmail, staffId },
      { expiresIn: SETUP_TOKEN_TTL },
    );
    return { hospitalId, slug: dto.slug, setupToken };
  }

  // Step 2 of sign-up. Free activates the hospital now. Pro returns a Stripe checkout link, and the hospital
  // activates when the webhook confirms payment.
  async choosePlan(dto: ChoosePlanDto) {
    const claims = await this.verifySetupToken(dto.setupToken);
    const { hospitalId, adminEmail, staffId } = claims;

    // Owner context: the public sign-up flow has no tenant session, and the setup token has already been verified.
    const subscription = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.subscription.findUnique({ where: { hospitalId }, select: { status: true } }),
    );
    if (!subscription) throw new UnauthorizedException('This setup link is no longer valid');
    if (subscription.status === 'active') throw new ConflictException('This hospital already has a plan');

    if (dto.plan === 'pro') {
      // Pro is paid for in the payments service. The admin app takes the setup token there for the checkout link.
      return { hospitalId, plan: 'pro' as const };
    }

    await this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      const free = await tx.plan.findUniqueOrThrow({ where: { code: 'free' } });
      await tx.subscription.update({ where: { hospitalId }, data: { planId: free.id, status: 'active' } });
      await tx.hospital.update({ where: { id: hospitalId }, data: { status: 'active' } });
    });
    // Signed in straight away, the same way a login is. The controller sets the session cookie from this token.
    const user: AuthUser = { sub: staffId, role: 'hospital_admin', hospitalId };
    const token = await this.jwt.signAsync(user);
    return { hospitalId, plan: 'free' as const, token };
  }

  // Is a hospital profile link free? Checked in owner context, so a pending hospital's link counts as taken.
  async hospitalSlugAvailable(slug: string) {
    const taken = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.hospital.findUnique({ where: { slug }, select: { id: true } }),
    );
    return { available: !taken };
  }

  // Step 1 of password reset, for every account type. The answer is the same whether or not the email has an
  // account, so the form cannot be used to find accounts. Only the hash of the token is stored.
  async requestPasswordReset(email: string) {
    const staff = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.staff.findUnique({ where: { email }, select: { id: true, deactivatedAt: true } }),
    );
    if (staff && !staff.deactivatedAt) {
      const token = randomBytes(32).toString('base64url');
      const base = process.env.APP_PUBLIC_URL ?? 'http://localhost:5173';
      // The token and the email are saved together, so the email exists only if the reset was set up.
      await this.prisma.withTenant({ role: 'owner' }, async (tx) => {
        const updated = await tx.staff.update({
          where: { id: staff.id },
          data: { passwordResetTokenHash: hashToken(token), passwordResetExpiresAt: new Date(Date.now() + RESET_TTL_MS) },
          select: { hospitalId: true },
        });
        await this.mailer.queuePasswordReset(tx, updated.hospitalId, email, `${base}/reset-password?token=${token}`);
      });
    }
    return { ok: true };
  }

  // Step 2 of password reset. The token works once and only until it expires. Sessions started before the
  // change are ended by the guard, through passwordChangedAt.
  async resetPassword(token: string, password: string) {
    const staff = await this.prisma.withTenant({ role: 'owner' }, (tx) =>
      tx.staff.findUnique({
        where: { passwordResetTokenHash: hashToken(token) },
        select: { id: true, passwordResetExpiresAt: true },
      }),
    );
    if (!staff || !staff.passwordResetExpiresAt || staff.passwordResetExpiresAt < new Date()) {
      throw new BadRequestException('This link is invalid or has expired. Request a new one.');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await this.prisma.withTenant({ role: 'owner' }, async (tx) => {
      await tx.staff.update({
        where: { id: staff.id },
        data: {
          passwordHash,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
          passwordChangedAt: new Date(),
        },
      });
      await revokeStaffSessions(tx, staff.id);
    });
    return { ok: true };
  }

  private async verifySetupToken(token: string): Promise<SetupClaims> {
    try {
      const claims = await this.jwt.verifyAsync<SetupClaims>(token);
      if (claims.purpose !== SETUP_PURPOSE) throw new Error('wrong token purpose');
      return claims;
    } catch {
      throw new UnauthorizedException('This setup link has expired. Start the registration again.');
    }
  }
}
