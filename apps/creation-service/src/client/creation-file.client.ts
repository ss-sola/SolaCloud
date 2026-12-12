import { RemoteCall, RemoteClientBase, RemoteService, ResponseUtil } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';

export interface CreationMediaRecord {
  mediaKey: string;
  type: 'image' | 'video' | 'html';
}

@Injectable()
@RemoteService({ name: 'middleware-service', url: 'http://localhost:3300/api' })
export class CreationFileClient extends RemoteClientBase {
  /** 仅返回属于指定作者的媒体类型，不转发存储路径或原始文件。 */
  @RemoteCall('/file/creation/lookup', 'POST', { retry: 'read' })
  lookup(input: { ownerId: number; keys: string[] }): Promise<ResponseUtil<CreationMediaRecord[]>> {
    return this.self.lookup(input);
  }
}
