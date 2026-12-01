import { Controller, Get } from '@nestjs/common';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get('overview')
  @RequirePermissions('reports:read')
  getOverview() {
    return this.analytics.getDashboardOverview();
  }
}
