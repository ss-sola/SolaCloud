import { randomUUID } from 'node:crypto';
import { ContextService } from '@nest-cloud/sdk';
import { AccountAccessIndex } from '@solacloud/account-access';
import { AuthorAccessGuard } from '../../modules/creation/auth/author-access.guard';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreationProfileService } from '../../modules/creation/service/creation-profile.service';
import { CreationService } from '../../modules/creation/service/creation.service';

const redis = {
  hget: vi.fn<(key: string, id: string) => Promise<string | null>>(),
  hset: vi.fn<(key: string, values: Record<string, string>) => Promise<number>>(),
};

beforeEach(() => {
  vi.spyOn(ContextService, 'getReq').mockReturnValue({
    sessionStore: { getKeyPrefix: () => 'login-domain', getRedisClient: () => redis },
  } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

describe('共享登录域的账号状态', () => {
  it('只投影启停标记，软删除及未同步账号默认不可用，登录域互相隔离', async () => {
    const state = new Map<string, Record<string, string>>();
    redis.hset.mockImplementation(async (key, fields) => {
      state.set(key, { ...state.get(key), ...fields });
      return Object.keys(fields).length;
    });
    redis.hget.mockImplementation(async (key, id) => state.get(key)?.[id] ?? null);
    const writer = new AccountAccessIndex({
      getKeyPrefix: () => 'login-domain',
      getRedisClient: () => redis,
    });
    const account = { id: 1, isEnabled: true, displayName: 'private' };
    await writer.publish([]);
    await writer.publish([
      account,
      { id: 2, isEnabled: false },
      { id: 3, isEnabled: true, deletedAt: new Date() },
    ]);
    expect(redis.hset).toHaveBeenCalledTimes(1);
    expect([...state.values()]).toEqual([{ 1: '1', 2: '0', 3: '0' }]);
    const reader = new AuthorAccessGuard();
    expect(await Promise.all([1, 2, 3, 4].map((id) => reader.enabled(id)))).toEqual([
      true,
      false,
      false,
      false,
    ]);
    const other = new AccountAccessIndex({
      getKeyPrefix: () => 'elsewhere',
      getRedisClient: () => redis,
    });
    expect(await other.enabled(1)).toBe(false);
    await writer.publish([{ id: 1, isEnabled: false }]);
    expect(await reader.enabled(1)).toBe(false);
  });

  it('存在会话也必须验证当前状态，存储不可用时返回 503', async () => {
    const access = new AuthorAccessGuard();
    vi.spyOn(ContextService, 'getCurrentAccount').mockReturnValue({ accountId: 17 } as never);
    redis.hget
      .mockResolvedValueOnce('1')
      .mockResolvedValueOnce('0')
      .mockRejectedValueOnce(new Error('offline'));
    await expect(access.canActivate()).resolves.toBe(true);
    await expect(access.canActivate()).rejects.toMatchObject({ status: 403 });
    await expect(access.canActivate()).rejects.toMatchObject({ status: 503 });
  });

  it('主页、详情与文件授权统一检查作者状态，无需载入账号表', async () => {
    const profile = { accountId: 7, slug: 'writer', nickname: '笔名', bio: '一句简介' };
    const repo = { find: vi.fn().mockResolvedValue([profile]) };
    const access = new AuthorAccessGuard();
    const profiles = new CreationProfileService(repo as never, access);
    const entries = {
      timeline: vi.fn(),
      item: vi.fn().mockResolvedValue({ ownerId: 7 }),
      allowsMedia: vi.fn().mockResolvedValue(true),
    };
    const service = new CreationService(entries as never, profiles, {} as never);
    const query = { ownerId: 7, mediaKey: randomUUID() };
    redis.hget.mockResolvedValue('0');
    await expect(
      service.publicFeed({ slug: 'writer', pageNum: 1, pageSize: 10 }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.publicItem(randomUUID())).rejects.toMatchObject({ status: 404 });
    expect(await service.allowsMedia(query)).toBe(false);
    expect(entries.timeline).not.toHaveBeenCalled();
    expect(entries.allowsMedia).not.toHaveBeenCalled();
    expect(repo.find).toHaveBeenCalledWith({ where: { accountId: 7 }, take: 1 });
    redis.hget.mockResolvedValue('1');
    expect(await profiles.visible({ slug: 'writer' })).toEqual({
      ownerId: 7,
      profile: { slug: 'writer', nickname: '笔名', bio: '一句简介' },
    });
    expect(await service.allowsMedia(query)).toBe(true);
    expect(entries.allowsMedia).toHaveBeenCalledWith(query);
  });
});
