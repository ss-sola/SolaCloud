import { randomUUID } from 'node:crypto';
import { ContextService } from '@nest-cloud/sdk';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreationContentService } from '../../modules/creation/service/creation-content.service';
import { CreationEntryService } from '../../modules/creation/service/creation-entry.service';
import { CreationService } from '../../modules/creation/service/creation.service';
import { CreationDocumentUtil } from '../../modules/creation/utils/creation-document.util';
import {
  CreationReleaseForm,
  CreationPublicFeedForm,
} from '../../modules/creation/form/creation.form';
import type { CreationDocument } from '../../modules/creation/creation.types';
import type { CreationEntry } from '../../modules/creation/entity/creation-entry.entity';

const mediaKey = randomUUID();
const id = randomUUID();
const article: CreationDocument = {
  kind: 'article',
  title: '第一次骑行',
  tags: ['日常'],
  blocks: [{ type: 'text', text: '湖边' }],
};
function setup() {
  const lookup = vi.fn().mockResolvedValue({ code: 200, data: [{ mediaKey, type: 'image' }] });
  const works = vi.fn().mockResolvedValue([]);
  const row = {
    shareId: id,
    ownerId: 8,
    published: article,
    publishedAt: new Date(),
    isPublic: true,
    draft: { ...article, title: '还没准备好的修改' },
    version: 3,
    createUser: 8,
  } as CreationEntry;
  const entries = {
    item: vi.fn().mockResolvedValue(row),
    works,
    add: vi.fn().mockResolvedValue(row),
    change: vi.fn(async (_identity, action) => ({ ...row, ...action(row) })),
    timeline: vi.fn().mockResolvedValue({ pageNum: 1, pageSize: 10, total: 1, list: [row] }),
    draftCount: vi.fn().mockResolvedValue(1),
  };
  const profile = { slug: 'sola', nickname: 'Sola', bio: '' };
  const profiles = { visible: vi.fn().mockResolvedValue({ profile, ownerId: 8 }) };
  const content = new CreationContentService({ lookup } as never, entries as never);
  const service = new CreationService(entries as never, profiles as never, content);
  const current = vi.spyOn(ContextService, 'getCurrentAccount').mockReturnValue({
    accountId: 8,
    permissionCodes: ['creation:read', 'creation:write', 'creation:publish'],
  } as never);
  return { content, service, entries, profile, row, lookup, current };
}
afterEach(() => {
  vi.restoreAllMocks();
});

describe('创作协议校验', () => {
  it('校验嵌套正文、公开范围、主页地址和分页上限', async () => {
    const form = plainToInstance(CreationReleaseForm, {
      document: { ...article, blocks: [{ type: 'image', mediaKey: 'x' }] },
      version: 0,
      visibility: 'true',
    });
    expect((await validate(form)).map((e) => e.property)).toEqual(
      expect.arrayContaining(['visibility', 'document']),
    );
    const query = plainToInstance(CreationPublicFeedForm, {
      slug: 'someone/else',
      pageSize: '1000',
      pageNum: 0,
    });
    expect((await validate(query)).map((e) => e.property)).toEqual(
      expect.arrayContaining(['slug', 'pageSize', 'pageNum']),
    );
  });

  it('文本块不能夹带素材授权字段，标签去重，非作品不能夹带项目链接', () => {
    const incoming = {
      ...article,
      href: 'https://example.org',
      blocks: [{ type: 'text' as const, text: '说明', mediaKey }],
      tags: ['#日常', '日常', ' '],
    };
    const safe = CreationDocumentUtil.normalize(incoming);
    expect(safe).toEqual({ ...article, blocks: [{ type: 'text', text: '说明' }] });
    expect(() =>
      CreationDocumentUtil.normalize({ ...article, blocks: [{ type: 'image' }] }),
    ).toThrow('无效内容块');
  });

  it('随记只允许图文，作品不允许引用其他作品，滑动对比必须有两张图片', async () => {
    const { content } = setup();
    await expect(
      content.validate(
        { ...article, kind: 'note', blocks: [{ type: 'video', mediaKey }] },
        8,
        true,
      ),
    ).rejects.toThrow('随记');
    await expect(
      content.validate(
        { ...article, kind: 'work', format: 'clock', blocks: [{ type: 'work', workId: id }] },
        8,
        true,
      ),
    ).rejects.toThrow('仅文章');
    await expect(
      content.validate(
        { ...article, kind: 'work', format: 'compare', blocks: [{ type: 'image', mediaKey }] },
        8,
        false,
      ),
    ).rejects.toThrow('两张');
  });

  it('只允许无凭据的 HTTP 链接，草稿可以暂时没有标题或内容', async () => {
    const { content } = setup();
    await expect(
      content.validate({ ...article, title: '', blocks: [] }, 8),
    ).resolves.toBeUndefined();
    await expect(content.validate({ ...article, title: '', blocks: [] }, 8, false)).rejects.toThrow(
      '标题',
    );
    for (const href of [
      'javascript:alert(1)',
      '//evil',
      'https://name:pw@localhost/',
      'data:text/html,test',
    ]) {
      await expect(
        content.validate({ ...article, kind: 'work', format: 'link', href }, 8, true),
      ).rejects.toThrow('项目地址');
    }
  });

  it('写入时按账号批量校验媒体，不能伪造媒体类型或绑定他人文件', async () => {
    const { content, lookup } = setup();
    const image = { type: 'image' as const, mediaKey };
    await content.validate({ ...article, blocks: [image, image] }, 8, false);
    expect(lookup).toHaveBeenCalledWith({ ownerId: 8, keys: [mediaKey] });
    await expect(
      content.validate({ ...article, blocks: [{ type: 'video', mediaKey }] }, 8),
    ).rejects.toThrow('素材');
    lookup.mockResolvedValueOnce({ code: 200, data: [] });
    await expect(content.validate({ ...article, blocks: [image] }, 8, true)).rejects.toThrow(
      '素材',
    );
  });
});

describe('发布和读取权限', () => {
  it('公开文章不能引用私密作品，作品撤回后正文仅留占位', async () => {
    const { service, content, entries, row } = setup();
    const doc: CreationDocument = {
      ...article,
      blocks: [{ type: 'work', workId: id, caption: '不公开的说明' }],
    };
    await expect(content.validate(doc, 8, true)).rejects.toThrow('请先公开');
    row.published = doc;
    const response = await service.publicItem(id);
    expect(response.item.document.blocks).toEqual([{ type: 'unavailable' }]);
    expect(response.works).toEqual({});
    expect(entries.works).toHaveBeenCalledWith([id], 8, true);
  });

  it('公开列表和详情只返回发布版本，未登录访问不会读取当前用户或草稿', async () => {
    const { service, entries, profile, row, current } = setup();
    current.mockImplementation(() => {
      throw Error('匿名请求没有会话');
    });
    const page = await service.publicFeed({ slug: 'sola', pageNum: 1, pageSize: 10 });
    const item = await service.publicItem(id);
    const expected = { id, document: article, publishedAt: row.publishedAt };
    expect(page.list).toEqual([expected]);
    expect(page.profile).toEqual(profile);
    expect(item.item).toEqual(expected);
    expect(entries.timeline).toHaveBeenCalledWith(expect.anything(), {
      ownerId: 8,
      guest: true,
      drafts: false,
    });
    expect(entries.draftCount).not.toHaveBeenCalled();
    expect(current).not.toHaveBeenCalled();
  });

  it('草稿编辑不替换发布版，删除改稿仅清空 draft，删除原文才删除整条记录', async () => {
    const { service, row, entries } = setup();
    const identity = { id, version: 3 };
    expect((await service.edit(id)).item.document.title).toBe('还没准备好的修改');
    await service.save({ ...identity, document: article });
    expect(entries.change.mock.calls[0][0]).toEqual({ ownerId: 8, shareId: id, version: 3 });
    expect(entries.change.mock.calls[0][1](row)).toEqual({ draft: article });
    await service.remove(identity, true);
    expect(entries.change.mock.calls[1][1](row)).toEqual({ draft: null });
    await service.remove(identity, false);
    expect(entries.change.mock.calls[2][1](row)).toBeNull();
  });

  it('没有公开权限不能直接发布或通过覆盖已公开内容绕过权限', async () => {
    const { service, current } = setup();
    current.mockReturnValue({ accountId: 8, permissionCodes: ['creation:write'] } as never);
    await expect(service.save({ document: article, version: 0 }, true)).rejects.toThrow(
      '公开发布权限',
    );
    await expect(service.save({ document: article, id, version: 3 }, false)).rejects.toThrow(
      '公开发布权限',
    );
    await expect(service.remove({ id, version: 3 }, false)).rejects.toThrow('公开发布权限');
  });

  it('草稿创建、修改和发布时间使用同一时钟，不与数据库默认时区混用', async () => {
    const { row } = setup();
    const repo = {
      create: (fields: Partial<CreationEntry>) => fields,
      save: vi.fn(async (fields: Partial<CreationEntry>) => fields),
      update: vi.fn(),
      findOne: vi.fn().mockResolvedValue({ ...row, id: 1 }),
    };
    const manager = { getRepository: () => repo };
    const service = new CreationEntryService({
      ...repo,
      manager: { transaction: (work: (m: typeof manager) => unknown) => work(manager) },
    } as never);
    const draft = await service.add(8, article);
    expect(draft.updatedAt).toBeInstanceOf(Date);
    expect(draft.createdAt).toEqual(draft.updatedAt);
    expect(draft.publishedAt).toBeNull();
    const released = await service.add(8, article, true);
    expect(released.publishedAt).toBeInstanceOf(Date);
    expect(released.updatedAt).toEqual(released.publishedAt);
    await service.change({ ownerId: 8, shareId: id, version: row.version }, () => ({
      draft: article,
    }));
    expect(repo.update).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        draft: article,
        updatedAt: expect.any(Date),
        version: row.version + 1,
      }),
    );
  });

  it('对同一作者和分享标识加行锁，过期版本或其他用户的记录不能被写入', async () => {
    const findOne = vi.fn().mockResolvedValueOnce({ version: 2 }).mockResolvedValueOnce(null);
    const manager = { getRepository: () => ({ findOne }) };
    const repo = {
      manager: { transaction: (work: (m: typeof manager) => unknown) => work(manager) },
    };
    const service = new CreationEntryService(repo as never);
    const change = vi.fn();
    await expect(service.change({ ownerId: 8, shareId: id, version: 1 }, change)).rejects.toThrow(
      '其他窗口',
    );
    await expect(service.change({ ownerId: 7, shareId: id, version: 2 }, change)).rejects.toThrow(
      '不存在',
    );
    expect(findOne).toHaveBeenLastCalledWith({
      where: { ownerId: 7, shareId: id },
      lock: { mode: 'pessimistic_write' },
    });
    expect(change).not.toHaveBeenCalled();
  });
});
