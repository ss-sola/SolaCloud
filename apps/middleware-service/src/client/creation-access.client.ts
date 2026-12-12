import { RemoteCall, RemoteClientBase, RemoteService, ResponseUtil } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';

@Injectable()
@RemoteService({ name: 'creation-service', url: 'http://localhost:3600/api' })
export class CreationAccessClient extends RemoteClientBase {
  /** 服务端取存储记录中的 ownerId，访客请求不能指定作者。 */
  @RemoteCall('/creation/public/media', 'GET')
  allows(input: { ownerId: number; mediaKey: string }): Promise<ResponseUtil<boolean>> {
    return this.self.allows(input);
  }
}
