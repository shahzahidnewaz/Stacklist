import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthenticatedUser } from '../auth/jwt-auth.guard';
import {
  AddMemberDto,
  CreateProjectDto,
  ListProjectsQueryDto,
  ProjectMemberResponse,
  ProjectResponse,
  SaveBoardDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './dto/project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: 'List the projects the caller belongs to' })
  async list(@CurrentUser() actor: AuthenticatedUser, @Query() query: ListProjectsQueryDto) {
    return this.projects.list(actor, query.includeArchived, query.page, query.size);
  }

  @Post()
  @ApiOperation({ summary: 'Create a project; the caller becomes its manager' })
  @ApiResponse({ status: 201, type: ProjectResponse })
  @ApiResponse({ status: 409, description: 'PROJECT_KEY_TAKEN' })
  @ApiResponse({ status: 422, description: 'Key format or date range rejected' })
  async create(@CurrentUser() actor: AuthenticatedUser, @Body() dto: CreateProjectDto) {
    return this.projects.create(actor, dto);
  }

  @Get(':key')
  @ApiOperation({ summary: 'Project detail' })
  @ApiResponse({ status: 200, type: ProjectResponse })
  @ApiResponse({ status: 404, description: 'NOT_FOUND, also when the caller is not a member' })
  async detail(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.projects.findByKeyForActor(key, actor);
  }

  @Patch(':key')
  @ApiOperation({ summary: 'Edit project details or archive the project; managers only' })
  @ApiResponse({ status: 200, type: ProjectResponse })
  @ApiResponse({ status: 403, description: 'FORBIDDEN_ROLE when the caller is not a project manager' })
  @ApiResponse({ status: 422, description: 'FIELD_IMMUTABLE when the key is changed' })
  async update(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projects.update(key, actor, dto);
  }

  @Delete(':key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete the project; managers only' })
  async remove(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string): Promise<void> {
    await this.projects.remove(key, actor);
  }

  @Get(':key/members')
  @ApiOperation({ summary: 'List project members' })
  @ApiResponse({ status: 200, type: [ProjectMemberResponse] })
  async members(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.projects.listMembers(key, actor);
  }

  @Post(':key/members')
  @ApiOperation({ summary: 'Add a member; managers only' })
  @ApiResponse({ status: 201, type: ProjectMemberResponse })
  async addMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.projects.addMember(key, actor, dto.userId, dto.role);
  }

  @Patch(':key/members/:userId')
  @ApiOperation({ summary: 'Change the project role of a member; managers only' })
  @ApiResponse({ status: 200, type: ProjectMemberResponse })
  async updateMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('userId') userId: string,
    @Body() dto: UpdateMemberDto,
  ) {
    return this.projects.updateMember(key, actor, userId, dto.role);
  }

  @Delete(':key/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member; their issues become unassigned' })
  @ApiResponse({ status: 204 })
  async removeMember(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Param('userId') userId: string,
  ): Promise<void> {
    await this.projects.removeMember(key, actor, userId);
  }

  @Get(':key/board-config')
  @ApiOperation({ summary: 'Board layout saved for this project' })
  async board(@CurrentUser() actor: AuthenticatedUser, @Param('key') key: string) {
    return this.projects.board(key, actor);
  }

  @Put(':key/board-config')
  @ApiOperation({ summary: 'Save the board layout' })
  async saveBoard(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: SaveBoardDto,
  ) {
    return this.projects.saveBoard(key, actor, dto.config);
  }
}
