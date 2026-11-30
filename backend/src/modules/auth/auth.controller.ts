import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import {
  AuthenticatedUser,
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { AuthService } from './auth.service';
import { AdminResetPinDto, PinLoginDto, ResetOwnPinDto } from './dto/auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('pin-login')
  pinLogin(@Body() dto: PinLoginDto, @Req() req: Request) {
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    return this.authService.pinLogin(dto, ip, ua);
  }

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }

  @Post('heartbeat')
  heartbeat(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.heartbeat(user);
  }

  @Post('logout')
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user);
  }

  @Post('pin-reset')
  resetOwnPin(@CurrentUser() user: AuthenticatedUser, @Body() dto: ResetOwnPinDto) {
    return this.authService.resetOwnPin(user, dto);
  }

  @Post('users/:userId/pin-reset')
  @RequirePermissions('teachers:write')
  adminResetPin(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('userId') userId: string,
    @Body() dto: AdminResetPinDto,
  ) {
    return this.authService.adminResetUserPin(actor, userId, dto);
  }

  @Get('sessions')
  listSessions(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listSessions(user);
  }

  @Delete('sessions/:id')
  revokeSession(@CurrentUser() actor: AuthenticatedUser, @Param('id') id: string) {
    return this.authService.revokeSession(actor, id);
  }

  @Get('devices')
  listDevices(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.listDevices(user);
  }

  @Patch('devices/:id/trust')
  @RequirePermissions('auth:sessions:manage')
  toggleDeviceTrust(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id') id: string,
    @Body('isTrusted') isTrusted: boolean,
  ) {
    return this.authService.toggleDeviceTrust(actor, id, Boolean(isTrusted));
  }
}
