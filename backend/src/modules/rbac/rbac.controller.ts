import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import {
  AuthenticatedUser,
  CurrentUser,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import {
  CreateRoleDto,
  CreateUserDto,
  UpdateRolePermissionsDto,
  UpdateUserDto,
} from './dto/rbac.dto';
import { RbacService } from './rbac.service';

@Controller('rbac')
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get('roles')
  @RequirePermissions('rbac:roles:read')
  listRoles() {
    return this.rbacService.listRoles();
  }

  @Get('permissions')
  @RequirePermissions('rbac:roles:read')
  listPermissions() {
    return this.rbacService.listPermissions();
  }

  @Post('roles')
  @RequirePermissions('rbac:roles:write')
  createRole(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateRoleDto) {
    return this.rbacService.createRole(actor, dto);
  }

  @Delete('roles/:id')
  @RequirePermissions('rbac:roles:write')
  deleteRole(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.rbacService.deleteRole(actor, id);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('rbac:roles:write')
  updateRolePermissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateRolePermissionsDto,
  ) {
    return this.rbacService.updateRolePermissions(actor, id, dto);
  }

  @Get('users')
  @RequirePermissions('rbac:roles:read')
  listUsers() {
    return this.rbacService.listUsers();
  }

  @Post('users')
  @RequirePermissions('rbac:roles:write')
  createUser(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateUserDto) {
    return this.rbacService.createUser(actor, dto);
  }

  @Patch('users/:id')
  @RequirePermissions('rbac:roles:write')
  updateUser(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.rbacService.updateUser(actor, id, dto);
  }

  @Delete('users/:id')
  @RequirePermissions('rbac:roles:write')
  deleteUser(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.rbacService.deleteUser(actor, id);
  }
}
