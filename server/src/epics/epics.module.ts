import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { EpicAssignController } from './epic-assign.controller';
import { EpicsController } from './epics.controller';
import { EpicsService } from './epics.service';

@Module({
  imports: [ProjectsModule],
  controllers: [EpicsController, EpicAssignController],
  providers: [EpicsService],
  exports: [EpicsService],
})
export class EpicsModule {}
