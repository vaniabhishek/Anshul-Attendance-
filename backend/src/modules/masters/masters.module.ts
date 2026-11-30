import { Module } from '@nestjs/common';
import { MastersExportService } from './masters-export.service';
import { MastersController } from './masters.controller';
import { MastersService } from './masters.service';

@Module({
  controllers: [MastersController],
  providers: [MastersService, MastersExportService],
  exports: [MastersService],
})
export class MastersModule {}
