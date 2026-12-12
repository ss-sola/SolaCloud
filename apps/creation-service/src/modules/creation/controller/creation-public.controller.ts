import { ResponseUtil } from '@nest-cloud/sdk';
import { Controller, Get, Header, Query } from '@nestjs/common';
import { CreationItemForm, CreationMediaForm, CreationPublicFeedForm } from '../form/creation.form';
import { CreationService } from '../service/creation.service';

@Controller('creation/public')
export class CreationPublicController {
  constructor(private readonly service: CreationService) {}

  @Get('feed')
  @Header('Cache-Control', 'no-store')
  async feed(@Query() query: CreationPublicFeedForm) {
    return ResponseUtil.success(await this.service.publicFeed(query));
  }

  @Get('item')
  @Header('Cache-Control', 'no-store')
  async item(@Query() query: CreationItemForm) {
    return ResponseUtil.success(await this.service.publicItem(query.id));
  }

  /** 文件服务只读 RPC，不加入浏览器网关白名单。 */
  @Get('media')
  @Header('Cache-Control', 'no-store')
  async media(@Query() query: CreationMediaForm) {
    return ResponseUtil.success(await this.service.allowsMedia(query));
  }
}
