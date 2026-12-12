import express from 'express';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ContextService, PermissionGuard, SessionAuthGuard } from '@nest-cloud/sdk';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MediaAccessGuard } from '../modules/file/auth/media-access.guard';
import { CreationTransferController } from '../modules/file/controller/creation-transfer.controller';
import { CreationMediaService } from '../modules/file/service/creation-media.service';
import { CreationMediaUtil } from '../modules/file/utils/creation-media.util';

describe('创作素材访问', () => {
  it.each(['upload', 'preview', 'lookup'] as const)(
    '账号停用后旧会话也不能访问 %s',
    async (method) => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        CreationTransferController.prototype[method],
      );
      expect(guards).toEqual([SessionAuthGuard, PermissionGuard, MediaAccessGuard]);
      const hget = vi.fn().mockResolvedValue('0');
      const request = vi.spyOn(ContextService, 'getReq').mockReturnValue({
        session: { account: { accountId: 8 } },
        sessionStore: { getRedisClient: () => ({ hget }), getKeyPrefix: () => 'test' },
      } as never);
      try {
        await expect(new MediaAccessGuard().canActivate()).rejects.toMatchObject({ status: 403 });
        expect(hget).toHaveBeenCalledWith(expect.any(String), '8');
      } finally {
        request.mockRestore();
      }
    },
  );

  it('按内容识别类型，不信任图片后缀，拒绝公开存储目录', () => {
    expect(() => CreationMediaUtil.detect(Buffer.from('<svg>'), 'test.jpeg', 5)).toThrow(
      '支持 JPG',
    );
    expect(CreationMediaUtil.detect(Buffer.from('ffd8ff00', 'hex'), 'x', 4)).toBe('image/jpeg');
    expect(CreationMediaUtil.detect(Buffer.from('<!doctype html>'), 'file.html', 16)).toBe(
      'text/plain',
    );
    expect(() => CreationMediaUtil.detect(Buffer.from('X'), 'test.htm', 1024 * 1024 + 1)).toThrow(
      '单文件 HTML',
    );
    expect(() =>
      CreationMediaUtil.checkRoot('public/uploads/protected', ['public/uploads']),
    ).toThrow('公开目录');
    expect(() => CreationMediaUtil.checkRoot('public', ['public'])).toThrow('公开目录');
    expect(() => CreationMediaUtil.checkRoot('private', ['public'])).not.toThrow();
  });

  it('只允许自己的预览，公开读取每次都重新确认，校验失败时关闭访问', async () => {
    const allows = vi
      .fn()
      .mockResolvedValueOnce({ code: 200, data: true })
      .mockResolvedValueOnce({ code: 200, data: false })
      .mockResolvedValueOnce({ code: 503, data: true });
    const service = new CreationMediaService({} as never, {} as never, { allows } as never);
    vi.spyOn(service, 'findAll').mockResolvedValue([
      { ownerId: 3, mediaKey: 'm', storagePath: 'asset', mimeType: 'video/mp4' },
    ] as never);
    const root = vi.spyOn(CreationMediaUtil, 'root').mockReturnValue('private');
    const current = vi
      .spyOn(ContextService, 'getCurrentAccount')
      .mockReturnValue({ accountId: 1 } as never);
    try {
      await expect(service.resolve('m', false)).rejects.toThrow('不可访问');
      await expect(service.lookup({ ownerId: 3, keys: ['m'] })).rejects.toThrow('无权');
      expect(allows).not.toHaveBeenCalled();
      await expect(service.resolve('m', true)).resolves.toMatchObject({ mimeType: 'video/mp4' });
      await expect(service.resolve('m', true)).rejects.toThrow('不可访问');
      await expect(service.resolve('m', true)).rejects.toThrow('不可访问');
      expect(allows).toHaveBeenCalledTimes(3);
    } finally {
      root.mockRestore();
      current.mockRestore();
    }
  });

  it('私有挂载根目录带点时仍能分段播放，HTML 只能下载为纯文本', async () => {
    const dir = await mkdtemp(join(tmpdir(), '.creation-media-'));
    const path = join(dir, 'asset');
    await writeFile(path, '0123456789');
    try {
      const resolve = vi
        .fn()
        .mockResolvedValueOnce({ path, mimeType: 'video/mp4' })
        .mockResolvedValueOnce({ path, mimeType: 'text/plain' });
      const controller = new CreationTransferController({ resolve } as never);
      const app = express();
      app.get('/media', (_req, res) => controller.read({ mediaKey: 'media' }, res));
      const part = await request(app)
        .get('/media')
        .set('Range', 'bytes=2-6')
        .expect(206)
        .expect('Content-Range', 'bytes 2-6/10')
        .expect('Cache-Control', /no-store/);
      expect(part.headers['content-length']).toBe('5');
      await request(app)
        .get('/media')
        .expect(200)
        .expect('Content-Disposition', /attachment/)
        .expect('Content-Type', /text\/plain/)
        .expect('X-Content-Type-Options', 'nosniff');
    } finally {
      await unlink(path);
      await rmdir(dir);
    }
  });
});
