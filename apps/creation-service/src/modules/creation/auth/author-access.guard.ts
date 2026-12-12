import { ContextService, ProjectException } from '@nest-cloud/sdk';
import { Injectable, type CanActivate } from '@nestjs/common';
import { AccountAccessGuard } from '@solacloud/account-access';

/** 使用本服务启动时加载的 SDK 上下文。 */
@Injectable()
export class AuthorAccessGuard extends AccountAccessGuard implements CanActivate {
  constructor() {
    super(ContextService, ProjectException);
  }
}
