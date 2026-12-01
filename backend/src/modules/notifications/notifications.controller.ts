import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import {
  SendTestNotificationDto,
  UpsertRuleDto,
  UpsertTemplateDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('templates')
  @RequirePermissions('notifications:manage')
  listTemplates() {
    return this.notifications.listTemplates();
  }

  @Post('templates')
  @RequirePermissions('notifications:manage')
  upsertTemplate(@Body() dto: UpsertTemplateDto) {
    return this.notifications.upsertTemplate(dto);
  }

  @Get('rules')
  @RequirePermissions('notifications:manage')
  listRules() {
    return this.notifications.listRules();
  }

  @Post('rules')
  @RequirePermissions('notifications:manage')
  upsertRule(@Body() dto: UpsertRuleDto) {
    return this.notifications.upsertRule(dto);
  }

  @Get('queue')
  @RequirePermissions('notifications:manage')
  listQueue() {
    return this.notifications.listQueueAndLogs();
  }

  @Post('queue-absence')
  @RequirePermissions('notifications:manage')
  queueAbsence(@Query('date') date?: string) {
    const target = date ?? new Date().toISOString().slice(0, 10);
    return this.notifications.queueAbsenceAlerts(target);
  }

  @Post('dispatch')
  @RequirePermissions('notifications:manage')
  dispatch() {
    return this.notifications.processPendingQueue();
  }

  @Post('test')
  @RequirePermissions('notifications:manage')
  sendTest(@Body() dto: SendTestNotificationDto) {
    return this.notifications.sendTest(dto);
  }
}
