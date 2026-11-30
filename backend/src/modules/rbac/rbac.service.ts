import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import { CreateRoleDto, UpdateRolePermissionsDto } from './dto/rbac.dto';

@Injectable()
export class RbacService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  listRoles() {
    return this.prisma.role.findMany({
      orderBy: { name: 'asc' },
      include: {
        permissions: {
          include: { permission: true },
        },
        _count: { select: { users: true } },
      },
    });
  }

  listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });
  }

  async createRole(actor: AuthenticatedUser, dto: CreateRoleDto) {
    const existing = await this.prisma.role.findUnique({ where: { code: dto.code } });
    if (existing) {
      throw new BadRequestException(`Role with code ${dto.code} already exists.`);
    }

    const role = await this.prisma.role.create({
      data: {
        code: dto.code,
        name: dto.name,
        description: dto.description,
        isSystem: false,
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'rbac',
      action: 'ROLE_CREATED',
      entityType: 'ROLE',
      entityId: role.id,
      details: { code: role.code, name: role.name },
    });

    return role;
  }

  async updateRolePermissions(
    actor: AuthenticatedUser,
    roleId: string,
    dto: UpdateRolePermissionsDto,
  ) {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    const validPerms = await this.prisma.permission.findMany({
      where: { id: { in: dto.permissionIds } },
    });

    if (validPerms.length !== dto.permissionIds.length) {
      throw new BadRequestException('One or more permission IDs are invalid.');
    }

    await this.prisma.$transaction([
      this.prisma.rolePermission.deleteMany({ where: { roleId } }),
      this.prisma.rolePermission.createMany({
        data: dto.permissionIds.map((permissionId) => ({ roleId, permissionId })),
      }),
    ]);

    await this.auditService.log({
      userId: actor.userId,
      module: 'rbac',
      action: 'ROLE_PERMISSIONS_UPDATED',
      entityType: 'ROLE',
      entityId: roleId,
      details: { permissionCount: dto.permissionIds.length },
    });

    return this.prisma.role.findUnique({
      where: { id: roleId },
      include: { permissions: { include: { permission: true } } },
    });
  }
}
