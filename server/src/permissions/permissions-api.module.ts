import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { ProjectPermissionsController, RolesController } from './permissions.controller';
import { PermissionsModule } from './permissions.module';

@Module({
  imports: [ProjectsModule, PermissionsModule],
  controllers: [RolesController, ProjectPermissionsController],
})
export class PermissionsApiModule {}
