import {
  PermissionGuard,
  RequirePermissions,
  ResponseUtil,
  SessionAuthGuard,
} from '@nest-cloud/sdk';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CREATION_PERMISSION as PERMISSION } from '../../../constants/creation.constants';
import { AuthorAccessGuard } from '../auth/author-access.guard';
import {
  CreationItemForm,
  CreationOwnerFeedForm,
  CreationProfileForm,
  CreationReleaseForm,
  CreationSaveForm,
  CreationVersionForm,
  CreationVisibilityForm,
} from '../form/creation.form';
import { CreationProfileService } from '../service/creation-profile.service';
import { CreationService } from '../service/creation.service';

@Controller('creation')
@UseGuards(SessionAuthGuard, PermissionGuard, AuthorAccessGuard)
export class CreationController {
  constructor(
    private readonly service: CreationService,
    private readonly profiles: CreationProfileService,
  ) {}

  @Post('open')
  @HttpCode(200)
  @RequirePermissions(PERMISSION.read)
  async open() {
    return ResponseUtil.success(await this.profiles.open());
  }

  @Put('profile')
  @RequirePermissions(PERMISSION.read, PERMISSION.write)
  async profile(@Body() body: CreationProfileForm) {
    return ResponseUtil.success(await this.profiles.save(body));
  }

  @Get('list')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions(PERMISSION.read)
  async list(@Query() query: CreationOwnerFeedForm) {
    return ResponseUtil.success(await this.service.mine(query));
  }

  @Get('edit')
  @Header('Cache-Control', 'private, no-store')
  @RequirePermissions(PERMISSION.read)
  async edit(@Query() query: CreationItemForm) {
    return ResponseUtil.success(await this.service.edit(query.id));
  }

  @Post('draft')
  @HttpCode(200)
  @RequirePermissions(PERMISSION.read, PERMISSION.write)
  async save(@Body() body: CreationSaveForm) {
    return ResponseUtil.success(await this.service.save(body));
  }

  @Post('release')
  @HttpCode(200)
  @RequirePermissions(PERMISSION.read, PERMISSION.write)
  async release(@Body() body: CreationReleaseForm) {
    return ResponseUtil.success(await this.service.save(body, body.visibility === 'public'));
  }

  @Put('visibility')
  @RequirePermissions(PERMISSION.read, PERMISSION.write, PERMISSION.publish)
  async visibility(@Body() body: CreationVisibilityForm) {
    return ResponseUtil.success(await this.service.visibility(body));
  }

  @Delete('draft')
  @RequirePermissions(PERMISSION.read, PERMISSION.write)
  async discard(@Query() query: CreationVersionForm) {
    return ResponseUtil.success(await this.service.remove(query, true));
  }

  @Delete('item')
  @RequirePermissions(PERMISSION.read, PERMISSION.write)
  async remove(@Query() query: CreationVersionForm) {
    return ResponseUtil.success(await this.service.remove(query, false));
  }
}
