import { Module } from '@nestjs/common';
import { AccessModule } from '../access/access.module';
import { EpicAssignController } from './epic-assign.controller';
import { EpicsController } from './epics.controller';
import { EpicsService } from './epics.service';

@Module({
  imports: [AccessModule],
  controllers: [EpicsController, EpicAssignController],
  providers: [EpicsService],
  exports: [EpicsService],
})
export class EpicsModule {}
