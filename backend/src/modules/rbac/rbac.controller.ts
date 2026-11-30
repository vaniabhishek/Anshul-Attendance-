import { Body, Controller, Get, Param, Post, Put } from '@nestjs/common';
import { AuthenticatedUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CreateRoleDto, UpdateRolePermissionsDto } from './dto/rbac.dto';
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

  @Put('roles/:id/permissions')
  @RequirePermissions('rbac:roles:write')
  updateRolePermissions(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateRolePermissionsDto,
  ) {
    return this.rbacService.updateRolePermissions(actor, id, dto);
  }
}
