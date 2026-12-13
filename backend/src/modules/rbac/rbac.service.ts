import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthenticatedUser } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';
import {
  CreateRoleDto,
  CreateUserDto,
  UpdateRolePermissionsDto,
  UpdateUserDto,
} from './dto/rbac.dto';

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
      orderBy: [{ mainModule: 'asc' }, { innerModule: 'asc' }, { action: 'asc' }],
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

  async deleteRole(actor: AuthenticatedUser, roleId: string) {
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: { _count: { select: { users: true } } },
    });
    if (!role) {
      throw new NotFoundException('Role not found.');
    }
    if (role.isSystem) {
      throw new BadRequestException('System roles cannot be deleted.');
    }
    if (role._count.users > 0) {
      throw new BadRequestException(
        `Cannot delete role "${role.name}" because ${role._count.users} user(s) are assigned to it.`,
      );
    }

    await this.prisma.role.delete({ where: { id: roleId } });
    await this.auditService.log({
      userId: actor.userId,
      module: 'rbac',
      action: 'ROLE_DELETED',
      entityType: 'ROLE',
      entityId: roleId,
      details: { code: role.code, name: role.name },
    });
    return { ok: true };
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
      ...(dto.permissionIds.length > 0
        ? [
            this.prisma.rolePermission.createMany({
              data: dto.permissionIds.map((permissionId) => ({ roleId, permissionId })),
            }),
          ]
        : []),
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

  listUsers() {
    return this.prisma.user.findMany({
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        mobile: true,
        roleId: true,
        isActive: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
        _count: { select: { sessions: true } },
      },
    });
  }

  async createUser(actor: AuthenticatedUser, dto: CreateUserDto) {
    const username = dto.username.trim();
    const existing = await this.prisma.user.findUnique({ where: { username } });
    if (existing) {
      throw new BadRequestException(`Username "${username}" already exists.`);
    }
    if (dto.email?.trim()) {
      const emailUsed = await this.prisma.user.findUnique({
        where: { email: dto.email.trim() },
      });
      if (emailUsed) {
        throw new BadRequestException(`Email "${dto.email.trim()}" already exists.`);
      }
    }

    const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
    if (!role) {
      throw new NotFoundException('Assigned role not found.');
    }

    const pinHash = await bcrypt.hash(dto.pin, 10);
    const created = await this.prisma.user.create({
      data: {
        username,
        fullName: dto.fullName.trim(),
        email: dto.email?.trim() || null,
        mobile: dto.mobile?.trim() || null,
        roleId: dto.roleId,
        pinHash,
        mustResetPin: false,
        isActive: dto.isActive ?? true,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        mobile: true,
        roleId: true,
        isActive: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'rbac',
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: created.id,
      details: { username: created.username, roleCode: role.code },
    });

    return created;
  }

  async updateUser(actor: AuthenticatedUser, userId: string, dto: UpdateUserDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (dto.roleId) {
      const role = await this.prisma.role.findUnique({ where: { id: dto.roleId } });
      if (!role) {
        throw new NotFoundException('Assigned role not found.');
      }
    }

    const data: Record<string, unknown> = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
    if (dto.email !== undefined) data.email = dto.email.trim() || null;
    if (dto.mobile !== undefined) data.mobile = dto.mobile.trim() || null;
    if (dto.roleId !== undefined) data.roleId = dto.roleId;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    if (dto.pin !== undefined && dto.pin.trim().length >= 4) {
      data.pinHash = await bcrypt.hash(dto.pin.trim(), 10);
      data.pinUpdatedAt = new Date();
      data.failedPinAttempts = 0;
      data.lockedUntil = null;
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        username: true,
        fullName: true,
        email: true,
        mobile: true,
        roleId: true,
        isActive: true,
        createdAt: true,
        role: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'rbac',
      action: 'USER_UPDATED',
      entityType: 'USER',
      entityId: userId,
      details: { username: updated.username, roleId: updated.roleId, isActive: updated.isActive },
    });

    return updated;
  }

  async deleteUser(actor: AuthenticatedUser, userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found.');
    }
    if (user.id === actor.userId) {
      throw new BadRequestException('You cannot delete your own active account.');
    }
    if (user.username === 'admin') {
      throw new BadRequestException('The primary admin account cannot be deleted.');
    }

    await this.prisma.user.delete({ where: { id: userId } });
    await this.auditService.log({
      userId: actor.userId,
      module: 'rbac',
      action: 'USER_DELETED',
      entityType: 'USER',
      entityId: userId,
      details: { username: user.username },
    });
    return { ok: true };
  }
}
