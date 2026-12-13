import { BadRequestException, Injectable, Module, Controller, Get, Patch, Body } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { IsObject, IsString } from 'class-validator';
import { AuthenticatedUser, CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../prisma/prisma.module';
import { AuditService } from '../audit/audit.service';

export class UpdateSettingDto {
  @IsString()
  key!: string;

  @IsObject()
  valueJson!: Record<string, unknown>;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listSettings() {
    const items = await this.prisma.systemSetting.findMany({ orderBy: { key: 'asc' } });
    return items.map((item) => ({
      ...item,
      valueJson: item.isSecret ? { masked: '********' } : item.valueJson,
    }));
  }

  async updateSetting(actor: AuthenticatedUser, dto: UpdateSettingDto) {
    const existing = await this.prisma.systemSetting.findUnique({ where: { key: dto.key } });
    if (!existing) {
      throw new BadRequestException(`Unknown setting key: ${dto.key}`);
    }

    if (dto.key === 'auth.idle_timeout_seconds') {
      const enabled = dto.valueJson.enabled;
      if (enabled !== undefined && typeof enabled !== 'boolean') {
        throw new BadRequestException('Idle timeout enabled flag must be a boolean.');
      }
      const seconds = Number(dto.valueJson.seconds);
      if (!Number.isInteger(seconds) || seconds < 15 || seconds > 86400) {
        throw new BadRequestException('Idle timeout seconds must be an integer between 15 and 86400.');
      }
    }

    if (dto.key === 'attendance.late_rule.teacher') {
      const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
      for (const field of [
        'reportingTime',
        'graceCutoffTime',
        'closingTime',
        'halfDayDepartureThreshold',
      ]) {
        const val = dto.valueJson[field];
        if (typeof val !== 'string' || !hhmm.test(val)) {
          throw new BadRequestException(`${field} must be in HH:mm 24-hour format.`);
        }
      }
      const threshold = Number(dto.valueJson.latePenaltyThreshold);
      const deduction = Number(dto.valueJson.latePenaltyDeductionDays);
      if (!Number.isInteger(threshold) || threshold < 1 || threshold > 31) {
        throw new BadRequestException('latePenaltyThreshold must be an integer between 1 and 31.');
      }
      if (Number.isNaN(deduction) || deduction < 0 || deduction > 5) {
        throw new BadRequestException('latePenaltyDeductionDays must be between 0 and 5.');
      }
    }

    if (dto.key === 'attendance.teacher_leave_policy') {
      const monthlyPaidLeaves = Number(dto.valueJson.monthlyPaidLeaves);
      if (Number.isNaN(monthlyPaidLeaves) || monthlyPaidLeaves < 0 || monthlyPaidLeaves > 31) {
        throw new BadRequestException('monthlyPaidLeaves must be between 0 and 31.');
      }
    }

    const updated = await this.prisma.systemSetting.update({
      where: { key: dto.key },
      data: { valueJson: dto.valueJson as Prisma.InputJsonValue },
    });

    await this.auditService.log({
      userId: actor.userId,
      module: 'settings',
      action: 'SETTING_UPDATED',
      entityType: 'SYSTEM_SETTING',
      entityId: dto.key,
      details: existing.isSecret ? { key: dto.key, masked: true } : { key: dto.key, value: dto.valueJson },
    });

    return {
      ...updated,
      valueJson: updated.isSecret ? { masked: '********' } : updated.valueJson,
    };
  }
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequirePermissions('settings:manage')
  list() {
    return this.settingsService.listSettings();
  }

  @Patch()
  @RequirePermissions('settings:manage')
  update(@CurrentUser() actor: AuthenticatedUser, @Body() dto: UpdateSettingDto) {
    return this.settingsService.updateSetting(actor, dto);
  }
}

@Module({
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
