import { Module } from '@nestjs/common';
import { TeachersExportService } from './teachers-export.service';
import { TeachersController } from './teachers.controller';
import { TeachersService } from './teachers.service';

@Module({
  controllers: [TeachersController],
  providers: [TeachersService, TeachersExportService],
  exports: [TeachersService],
})
export class TeachersModule {}
