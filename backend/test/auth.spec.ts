import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DevicePlatform } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthService } from '../src/modules/auth/auth.service';
import { JwtStrategy } from '../src/modules/auth/jwt.strategy';

describe('AuthService & Idle Session Guard', () => {
  const mockAuditService = {
    log: jest.fn().mockResolvedValue(undefined),
  };

  const createMockPrisma = () => ({
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    device: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    userSession: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    systemSetting: {
      findUnique: jest.fn(),
    },
    $transaction: jest.fn(),
  });

  it('logs in with valid 6-digit PIN and returns configured 60s idle timeout', async () => {
    const prisma = createMockPrisma();
    const pinHash = await bcrypt.hash('123456', 4);

    prisma.user.findFirst.mockResolvedValue({
      id: 'user-1',
      username: 'admin',
      fullName: 'School Administrator',
      email: 'admin@school.local',
      mobile: '9999999999',
      pinHash,
      mustResetPin: false,
      failedPinAttempts: 0,
      lockedUntil: null,
      isActive: true,
      role: {
        id: 'role-1',
        code: 'SCHOOL_ADMIN',
        name: 'School Administrator',
        permissions: [{ permission: { key: 'settings:manage' } }],
      },
    });
    prisma.device.findUnique.mockResolvedValue(null);
    prisma.device.create.mockResolvedValue({
      id: 'dev-1',
      deviceIdentifier: 'web-browser-1',
      deviceName: 'Admin Chrome',
      platform: DevicePlatform.WEB,
      isTrusted: true,
    });
    prisma.userSession.create.mockResolvedValue({
      id: 'sess-1',
      expiresAt: new Date(Date.now() + 3600_000),
      lastActivityAt: new Date(),
    });
    prisma.systemSetting.findUnique.mockResolvedValue({
      key: 'auth.idle_timeout_seconds',
      valueJson: { seconds: 60 },
    });

    const jwtService = new JwtService({ secret: 'test-secret' });
    const configService = new ConfigService({
      JWT_ACCESS_TTL_SECONDS: 43200,
      DEFAULT_IDLE_TIMEOUT_SECONDS: 60,
    });

    const service = new AuthService(
      prisma as any,
      jwtService,
      configService,
      mockAuditService as any,
    );

    const res = await service.pinLogin({
      username: 'admin',
      pin: '123456',
      deviceIdentifier: 'web-browser-1',
      deviceName: 'Admin Chrome',
      platform: DevicePlatform.WEB,
    });

    expect(res.accessToken).toBeTruthy();
    expect(res.idleTimeoutSeconds).toBe(60);
    expect(res.user.permissions).toContain('settings:manage');
  });

  it('rejects session when inactive for longer than configured 60s timeout', async () => {
    const prisma = createMockPrisma();
    const staleDate = new Date(Date.now() - 65_000); // 65 seconds ago

    prisma.userSession.findUnique.mockResolvedValue({
      id: 'sess-stale',
      userId: 'user-1',
      deviceId: 'dev-1',
      tokenJti: 'jti-1',
      lastActivityAt: staleDate,
      expiresAt: new Date(Date.now() + 3600_000),
      revokedAt: null,
      user: {
        id: 'user-1',
        username: 'admin',
        fullName: 'Admin',
        roleId: 'role-1',
        isActive: true,
        role: {
          code: 'SCHOOL_ADMIN',
          permissions: [],
        },
      },
      device: {
        id: 'dev-1',
        isTrusted: true,
      },
    });
    prisma.systemSetting.findUnique.mockResolvedValue({
      key: 'auth.idle_timeout_seconds',
      valueJson: { seconds: 60 },
    });
    prisma.userSession.update.mockResolvedValue({});

    const strategy = new JwtStrategy(
      new ConfigService({ JWT_ACCESS_SECRET: 'test-secret' }),
      prisma as any,
    );

    await expect(
      strategy.validate({
        sub: 'user-1',
        jti: 'jti-1',
        deviceId: 'dev-1',
        roleCode: 'SCHOOL_ADMIN',
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(prisma.userSession.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sess-stale' },
        data: expect.objectContaining({ revokeReason: 'IDLE_TIMEOUT' }),
      }),
    );
  });
});
