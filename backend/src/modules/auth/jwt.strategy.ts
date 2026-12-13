import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../prisma/prisma.module';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';

export interface JwtPayload {
  sub: string;
  jti: string;
  deviceId: string;
  roleCode: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_ACCESS_SECRET', 'dev-secret-change-me'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthenticatedUser> {
    const session = await this.prisma.userSession.findUnique({
      where: { tokenJti: payload.jti },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
        device: true,
      },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException({
        code: 'SESSION_INVALID',
        message: 'Session is expired or has been revoked.',
      });
    }

    if (!session.user.isActive || !session.device.isTrusted) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_OR_DEVICE_DISABLED',
        message: 'User account or device is inactive.',
      });
    }

    // Check configurable inactivity timeout (0 or enabled=false means disabled)
    const timeoutSetting = await this.prisma.systemSetting.findUnique({
      where: { key: 'auth.idle_timeout_seconds' },
    });
    const timeoutJson = timeoutSetting?.valueJson as { enabled?: boolean; seconds?: number } | null;
    const configuredSeconds =
      timeoutJson?.enabled === false
        ? 0
        : (timeoutJson?.seconds ?? Number(process.env.DEFAULT_IDLE_TIMEOUT_SECONDS ?? 60));

    const now = new Date();
    const idleMs = now.getTime() - session.lastActivityAt.getTime();
    if (configuredSeconds > 0 && idleMs > configuredSeconds * 1000) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokeReason: 'IDLE_TIMEOUT',
        },
      });
      throw new UnauthorizedException({
        code: 'SESSION_IDLE_EXPIRED',
        message: `Session expired after ${configuredSeconds}s of inactivity.`,
      });
    }

    // Update sliding activity timestamp
    await this.prisma.userSession.update({
      where: { id: session.id },
      data: { lastActivityAt: now },
    });

    await this.prisma.device.update({
      where: { id: session.deviceId },
      data: { lastSeenAt: now },
    });

    const permissions = session.user.role.permissions.map((rp) => rp.permission.key);

    return {
      userId: session.user.id,
      username: session.user.username,
      fullName: session.user.fullName,
      roleId: session.user.roleId,
      roleCode: session.user.role.code,
      permissions,
      sessionId: session.id,
      deviceId: session.deviceId,
      tokenJti: session.tokenJti,
    };
  }
}
