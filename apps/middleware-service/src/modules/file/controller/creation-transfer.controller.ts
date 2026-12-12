import {
  ContextService,
  PermissionGuard,
  RequirePermissions,
  ResponseUtil,
  SessionAuthGuard,
} from '@nest-cloud/sdk';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { MediaAccessGuard } from '../auth/media-access.guard';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { mkdir } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { CREATION_MEDIA as MEDIA } from '../../../constants/creation-media.constants';
import { FILE_UPLOAD_FIELD_NAME, INTERCEPTOR_UPLOAD_MAX_SIZE_BYTES } from '../file.constants';
import { CreationMediaLookupForm, CreationMediaQueryForm } from '../form/creation-media.form';
import { CreationMediaService } from '../service/creation-media.service';
import { CreationMediaUtil } from '../utils/creation-media.util';

const transfer = FileInterceptor(FILE_UPLOAD_FIELD_NAME, {
  storage: diskStorage({
    destination: (_req, _file, done) => {
      // Multer 生成无扩展名的随机存储名。超限或中断由其回收临时文件。
      void Promise.resolve()
        .then(async () => {
          const root = CreationMediaUtil.root();
          await mkdir(root, { recursive: true });
          return root;
        })
        .then(
          (root) => done(null, root),
          (error: Error) => done(error, ''),
        );
    },
  }),
  limits: { fileSize: INTERCEPTOR_UPLOAD_MAX_SIZE_BYTES, files: 1, fields: 0 },
});

/** 文件传输协议。仅开放上传、所有者预览和实时校验后的公开读取。 */
@Controller('file/creation')
export class CreationTransferController {
  constructor(private readonly media: CreationMediaService) {}

  @Post('upload')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard, PermissionGuard, MediaAccessGuard)
  @RequirePermissions(MEDIA.read, MEDIA.write)
  @UseInterceptors(transfer)
  async upload(@UploadedFile() file: Express.Multer.File) {
    const { mediaKey, mimeType, size } = await this.media.store(file);
    const req = ContextService.getReq();
    const protocol = req.header('x-forwarded-proto') === 'https' ? 'https' : req.protocol;
    const host = req.header('x-forwarded-host') || req.header('host');
    const url = `${protocol}://${host}${MEDIA.preview}?mediaKey=${mediaKey}`;
    return ResponseUtil.success({
      mediaKey,
      type: CreationMediaUtil.type(mimeType),
      size,
      url,
      previewUrl: url,
    });
  }

  @Post('lookup')
  @HttpCode(200)
  @UseGuards(SessionAuthGuard, PermissionGuard, MediaAccessGuard)
  @RequirePermissions(MEDIA.read, MEDIA.write)
  async lookup(@Body() body: CreationMediaLookupForm) {
    return ResponseUtil.success(await this.media.lookup(body));
  }

  @Get('preview')
  @UseGuards(SessionAuthGuard, PermissionGuard, MediaAccessGuard)
  @RequirePermissions(MEDIA.read)
  async preview(@Query() query: CreationMediaQueryForm, @Res() res: Response) {
    return this.send(query, res, false);
  }

  @Get('public')
  async read(@Query() query: CreationMediaQueryForm, @Res() res: Response) {
    return this.send(query, res, true);
  }

  private async send({ mediaKey }: CreationMediaQueryForm, res: Response, guest: boolean) {
    const { path, mimeType } = await this.media.resolve(mediaKey, guest);
    res.set({
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Type': mimeType,
      'Content-Disposition':
        mimeType === 'text/plain' ? 'attachment; filename="source.txt"' : 'inline',
    });
    // 只传输已验证的相对文件名，兼容 .local-data 等隐藏挂载根目录。
    res.sendFile(basename(path), {
      root: dirname(path),
      acceptRanges: true,
      cacheControl: false,
      lastModified: false,
    });
  }
}
