import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.module';

export interface AuditLogInput {
  userId?: string;
  deviceId?: string;
  module: string;
  action: string;
  entityType?: string;
  entityId?: string;
  ipAddress?: string;
  details?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput): Promise<void> {
    await this.prisma.systemAuditLog.create({
      data: {
        userId: input.userId ?? null,
        deviceId: input.deviceId ?? null,
        module: input.module,
        action: input.action,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
        ipAddress: input.ipAddress ?? null,
        detailsJson: (input.details ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async queryLogs(params: { module?: string; limit?: number; offset?: number }) {
    const limit = Math.min(params.limit ?? 50, 200);
    const offset = params.offset ?? 0;

    const where = params.module ? { module: params.module } : {};
    const [items, total] = await Promise.all([
      this.prisma.systemAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: limit,
        skip: offset,
        include: {
          user: {
            select: { id: true, username: true, fullName: true },
          },
        },
      }),
      this.prisma.systemAuditLog.count({ where }),
    ]);

    return { items, total, limit, offset };
  }
}
