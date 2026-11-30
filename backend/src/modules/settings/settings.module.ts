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
      const seconds = Number(dto.valueJson.seconds);
      if (!Number.isInteger(seconds) || seconds < 15 || seconds > 86400) {
        throw new BadRequestException('Idle timeout seconds must be an integer between 15 and 86400.');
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
