import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { AdminResetPinDto, PinLoginDto, ResetOwnPinDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  async getIdleTimeoutSeconds(): Promise<number> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'auth.idle_timeout_seconds' },
    });
    const valueJson = setting?.valueJson as { enabled?: boolean; seconds?: number } | null;
    if (valueJson?.enabled === false) {
      return 0;
    }
    const value = valueJson?.seconds;
    return typeof value === 'number' && value > 0
      ? value
      : this.configService.get<number>('DEFAULT_IDLE_TIMEOUT_SECONDS', 60);
  }

  private async getLockoutPolicy(): Promise<{
    enabled: boolean;
    maxAttempts: number;
    lockoutMinutes: number;
  }> {
    const setting = await this.prisma.systemSetting.findUnique({
      where: { key: 'auth.max_failed_pin_attempts' },
    });
    const val =
      (setting?.valueJson as {
        enabled?: boolean;
        maxAttempts?: number;
        lockoutMinutes?: number;
      } | null) ?? {};
    return {
      enabled: val.enabled !== false,
      maxAttempts: val.maxAttempts ?? 5,
      lockoutMinutes: val.lockoutMinutes ?? 15,
    };
  }

  async pinLogin(dto: PinLoginDto, ipAddress?: string, userAgent?: string) {
    const user = await this.prisma.user.findFirst({
      where: {
        OR: [{ username: dto.username }, { email: dto.username }, { mobile: dto.username }],
      },
      include: {
        role: {
          include: {
            permissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials or inactive account.');
    }

    const policy = await this.getLockoutPolicy();
    const now = new Date();
    if (policy.enabled && user.lockedUntil && user.lockedUntil > now) {
      throw new UnauthorizedException(
        `Account temporarily locked due to failed PIN attempts. Try again after ${user.lockedUntil.toISOString()}.`,
      );
    }

    const pinValid = await bcrypt.compare(dto.pin, user.pinHash);
    if (!pinValid) {
      const nextAttempts = user.failedPinAttempts + 1;
      const shouldLock = policy.enabled && nextAttempts >= policy.maxAttempts;

      if (policy.enabled) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedPinAttempts: shouldLock ? 0 : nextAttempts,
            lockedUntil: shouldLock
              ? new Date(now.getTime() + policy.lockoutMinutes * 60 * 1000)
              : null,
          },
        });
      }

      await this.auditService.log({
        userId: user.id,
        module: 'auth',
        action: 'PIN_LOGIN_FAILED',
        ipAddress,
        details: { attempts: nextAttempts, locked: shouldLock },
      });

      throw new UnauthorizedException('Invalid username or PIN.');
    }

    // Reset failed attempts
    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedPinAttempts: 0, lockedUntil: null },
    });

    // Register or verify device
    const existingDevice = await this.prisma.device.findUnique({
      where: { deviceIdentifier: dto.deviceIdentifier },
    });

    if (existingDevice && existingDevice.userId !== user.id) {
      // Allow shared school tablets by reassigning device binding cleanly or updating userId
      await this.prisma.device.update({
        where: { id: existingDevice.id },
        data: {
          userId: user.id,
          deviceName: dto.deviceName,
          platform: dto.platform,
          appVersion: dto.appVersion,
          lastSeenAt: now,
        },
      });
    }

    const device = existingDevice
      ? await this.prisma.device.update({
          where: { id: existingDevice.id },
          data: {
            deviceName: dto.deviceName,
            platform: dto.platform,
            appVersion: dto.appVersion,
            lastSeenAt: now,
          },
        })
      : await this.prisma.device.create({
          data: {
            userId: user.id,
            deviceIdentifier: dto.deviceIdentifier,
            deviceName: dto.deviceName,
            platform: dto.platform,
            appVersion: dto.appVersion,
            isTrusted: true,
            lastSeenAt: now,
          },
        });

    if (!device.isTrusted) {
      throw new ForbiddenException('This device has been untrusted/blocked by the administrator.');
    }

    const ttlSeconds = Number(this.configService.get<number>('JWT_ACCESS_TTL_SECONDS', 43200));
    const tokenJti = uuidv4();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        deviceId: device.id,
        tokenJti,
        lastActivityAt: now,
        expiresAt,
        ipAddress,
        userAgent,
      },
    });

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        jti: tokenJti,
        deviceId: device.id,
        roleCode: user.role.code,
      },
      { expiresIn: ttlSeconds },
    );

    const idleTimeoutSeconds = await this.getIdleTimeoutSeconds();
    const permissions = user.role.permissions.map((rp) => rp.permission.key);

    await this.auditService.log({
      userId: user.id,
      deviceId: device.id,
      module: 'auth',
      action: 'PIN_LOGIN_SUCCESS',
      ipAddress,
      details: { platform: dto.platform, sessionId: session.id },
    });

    return {
      accessToken,
      idleTimeoutSeconds,
      mustResetPin: user.mustResetPin,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        role: {
          id: user.role.id,
          code: user.role.code,
          name: user.role.name,
        },
        permissions,
      },
      device: {
        id: device.id,
        deviceIdentifier: device.deviceIdentifier,
        deviceName: device.deviceName,
        platform: device.platform,
      },
      session: {
        id: session.id,
        expiresAt: session.expiresAt,
        lastActivityAt: session.lastActivityAt,
      },
    };
  }

  async heartbeat(user: AuthenticatedUser) {
    const idleTimeoutSeconds = await this.getIdleTimeoutSeconds();
    return {
      ok: true,
      serverTime: new Date().toISOString(),
      idleTimeoutSeconds,
      sessionId: user.sessionId,
    };
  }

  async logout(user: AuthenticatedUser) {
    await this.prisma.userSession.update({
      where: { id: user.sessionId },
      data: {
        revokedAt: new Date(),
        revokeReason: 'USER_LOGOUT',
      },
    });

    await this.auditService.log({
      userId: user.userId,
      deviceId: user.deviceId,
      module: 'auth',
      action: 'LOGOUT',
      details: { sessionId: user.sessionId },
    });

    return { ok: true };
  }

  async resetOwnPin(user: AuthenticatedUser, dto: ResetOwnPinDto) {
    if (dto.currentPin === dto.newPin) {
      throw new BadRequestException('New PIN must differ from current PIN.');
    }

    const dbUser = await this.prisma.user.findUnique({ where: { id: user.userId } });
    if (!dbUser) {
      throw new NotFoundException('User not found.');
    }

    const matches = await bcrypt.compare(dto.currentPin, dbUser.pinHash);
    if (!matches) {
      throw new UnauthorizedException('Current 6-digit PIN is incorrect.');
    }

    const newHash = await bcrypt.hash(dto.newPin, 10);
    await this.prisma.user.update({
      where: { id: dbUser.id },
      data: {
        pinHash: newHash,
        pinUpdatedAt: new Date(),
        mustResetPin: false,
      },
    });

    await this.auditService.log({
      userId: user.userId,
      deviceId: user.deviceId,
      module: 'auth',
      action: 'PIN_SELF_RESET',
    });

    return { ok: true, message: '6-digit PIN updated successfully.' };
  }

  async adminResetUserPin(actor: AuthenticatedUser, targetUserId: string, dto: AdminResetPinDto) {
    const target = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!target) {
      throw new NotFoundException('Target user not found.');
    }

    const newHash = await bcrypt.hash(dto.newPin, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: targetUserId },
        data: {
          pinHash: newHash,
          pinUpdatedAt: new Date(),
          mustResetPin: false,
          failedPinAttempts: 0,
          lockedUntil: null,
        },
      }),
      // Revoke existing active sessions for safety
      this.prisma.userSession.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'ADMIN_PIN_RESET' },
      }),
    ]);

    await this.auditService.log({
      userId: actor.userId,
      deviceId: actor.deviceId,
      module: 'auth',
      action: 'ADMIN_PIN_RESET',
      entityType: 'USER',
      entityId: targetUserId,
    });

    return { ok: true, message: 'User 6-digit PIN reset and active sessions revoked.' };
  }

  async listSessions(user: AuthenticatedUser) {
    const canManageAll = user.permissions.includes('auth:sessions:manage');
    return this.prisma.userSession.findMany({
      where: canManageAll ? {} : { userId: user.userId },
      orderBy: { lastActivityAt: 'desc' },
      take: 100,
      include: {
        user: { select: { id: true, username: true, fullName: true } },
        device: true,
      },
    });
  }

  async revokeSession(actor: AuthenticatedUser, sessionId: string) {
    const session = await this.prisma.userSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      throw new NotFoundException('Session not found.');
    }

    const canManageAll = actor.permissions.includes('auth:sessions:manage');
    if (!canManageAll && session.userId !== actor.userId) {
      throw new ForbiddenException('You can only revoke your own sessions.');
    }

    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date(), revokeReason: 'MANUAL_REVOCATION' },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'auth',
      action: 'SESSION_REVOKED',
      entityType: 'USER_SESSION',
      entityId: sessionId,
    });

    return { ok: true };
  }

  async listDevices(user: AuthenticatedUser) {
    const canManageAll = user.permissions.includes('auth:sessions:manage');
    return this.prisma.device.findMany({
      where: canManageAll ? {} : { userId: user.userId },
      orderBy: { lastSeenAt: 'desc' },
      include: {
        user: { select: { id: true, username: true, fullName: true } },
      },
    });
  }

  async toggleDeviceTrust(actor: AuthenticatedUser, deviceId: string, isTrusted: boolean) {
    const device = await this.prisma.device.findUnique({ where: { id: deviceId } });
    if (!device) {
      throw new NotFoundException('Device not found.');
    }

    await this.prisma.device.update({
      where: { id: deviceId },
      data: { isTrusted },
    });

    if (!isTrusted) {
      await this.prisma.userSession.updateMany({
        where: { deviceId, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'DEVICE_UNTRUSTED' },
      });
    }

    await this.auditService.log({
      userId: actor.userId,
      module: 'auth',
      action: isTrusted ? 'DEVICE_TRUSTED' : 'DEVICE_BLOCKED',
      entityType: 'DEVICE',
      entityId: deviceId,
    });

    return { ok: true, isTrusted };
  }
}
