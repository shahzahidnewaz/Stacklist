import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { LinksController } from './links.controller';
import { LinksService } from './links.service';

@Module({
  imports: [ProjectsModule],
  controllers: [LinksController],
  providers: [LinksService],
  exports: [LinksService],
})
export class LinksModule {}
