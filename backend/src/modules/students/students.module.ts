import { Module } from '@nestjs/common';
import { StudentsExportService } from './students-export.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  controllers: [StudentsController],
  providers: [StudentsService, StudentsExportService],
  exports: [StudentsService],
})
export class StudentsModule {}
