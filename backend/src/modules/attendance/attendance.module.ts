import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BiometricsModule } from '../biometrics/biometrics.module';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';

@Module({
  imports: [AuditModule, BiometricsModule],
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}
