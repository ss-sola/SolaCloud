import { BaseService, ContextService, ProjectException } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { open } from 'node:fs/promises';
import { In, Repository } from 'typeorm';
import { CreationAccessClient } from '../../../client/creation-access.client';
import { MiddlewareConfigKeys } from '../../../config-keys';
import { CREATION_MEDIA } from '../../../constants/creation-media.constants';
import { MiddlewareConfigUtil } from '../../../utils/middleware-config.util';
import { CreationMedia } from '../entity/creation-media.entity';
import { DEFAULT_UPLOAD_MAX_SIZE_BYTES } from '../file.constants';
import type { CreationMediaLookupForm } from '../form/creation-media.form';
import { CreationMediaUtil } from '../utils/creation-media.util';
import { FileUploadUtil } from '../utils/file-upload.util';
import { FileStorageService } from './file-storage.service';

@Injectable()
export class CreationMediaService extends BaseService<CreationMedia> {
  constructor(
    @InjectRepository(CreationMedia) repo: Repository<CreationMedia>,
    private readonly storage: FileStorageService,
    private readonly access: CreationAccessClient,
  ) {
    super(repo);
  }

  async store(file?: Express.Multer.File) {
    if (!file) throw new ProjectException('请选择素材', 400);
    const rootDir = CreationMediaUtil.root();
    const storagePath = file.filename;
    try {
      const maxSize = MiddlewareConfigUtil.getNumber(
        MiddlewareConfigKeys.UploadMaxSizeBytes,
        DEFAULT_UPLOAD_MAX_SIZE_BYTES,
      );
      if (file.size > maxSize) throw new ProjectException('文件超过上传限制', 413);
      const handle = await open(FileUploadUtil.resolveSafePath(rootDir, storagePath), 'r');
      const header = Buffer.alloc(CREATION_MEDIA.headerBytes);
      try {
        const { bytesRead } = await handle.read(header);
        const mimeType = CreationMediaUtil.detect(
          header.subarray(0, bytesRead),
          file.originalname,
          file.size,
        );
        return await this.create({
          mediaKey: randomUUID(),
          storagePath,
          ownerId: ContextService.getCurrentAccount().accountId,
          size: file.size,
          mimeType,
        });
      } finally {
        await handle.close();
      }
    } catch (error) {
      await this.storage.removeStorage({ rootDir, storagePath });
      throw error;
    }
  }

  async lookup({ ownerId, keys }: CreationMediaLookupForm) {
    if (ownerId !== ContextService.getCurrentAccount().accountId)
      throw new ProjectException('无权查询该素材', 403);
    const rows = await this.findAll({ where: { ownerId, mediaKey: In(keys) } });
    return rows.map(({ mediaKey, mimeType }) => ({
      mediaKey,
      type: CreationMediaUtil.type(mimeType),
    }));
  }

  async resolve(mediaKey: string, guest: boolean) {
    const [media] = await this.findAll({ where: { mediaKey } });
    const missing = () => new ProjectException('素材不存在或不可访问', 404);
    if (!media) throw missing();
    if (guest) {
      const grant = await this.access.allows({ ownerId: media.ownerId, mediaKey: media.mediaKey });
      if (grant.code !== 200 || grant.data !== true) throw missing();
    } else if (media.ownerId !== ContextService.getCurrentAccount().accountId) {
      throw missing();
    }
    return {
      path: FileUploadUtil.resolveSafePath(CreationMediaUtil.root(), media.storagePath),
      mimeType: media.mimeType,
    };
  }
}
