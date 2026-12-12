import { randomUUID } from 'node:crypto';
import { BaseService, ContextService, ProjectException } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CREATION_INITIAL,
  CREATION_LIMITS,
  CREATION_PERMISSION,
} from '../../../constants/creation.constants';
import { AuthorAccessGuard } from '../auth/author-access.guard';
import { CreationProfile } from '../entity/creation-profile.entity';
import type { CreationProfileForm } from '../form/creation.form';

@Injectable()
export class CreationProfileService extends BaseService<CreationProfile> {
  constructor(
    @InjectRepository(CreationProfile) repo: Repository<CreationProfile>,
    private readonly access: AuthorAccessGuard,
  ) {
    super(repo);
  }

  /** 公开昵称与登录名完全独立，不把账号或权限信息返回给访客。 */
  async open() {
    const codes = ContextService.getCurrentAccount().permissionCodes ?? [];
    const canWrite = codes.includes(CREATION_PERMISSION.write);
    return {
      profile: await this.getOrCreate(),
      canWrite,
      canPublish: canWrite && codes.includes(CREATION_PERMISSION.publish),
    };
  }

  private async getOrCreate() {
    const { accountId, displayName } = ContextService.getCurrentAccount();
    const [current] = await this.findAll({ where: { accountId } });
    if (current) return this.view(current);
    const initial = accountId === CREATION_INITIAL.accountId;
    try {
      return this.view(
        await this.create({
          accountId,
          slug: initial ? CREATION_INITIAL.slug : `writer-${randomUUID().slice(0, 12)}`,
          nickname: initial
            ? CREATION_INITIAL.nickname
            : (displayName || '作者').slice(0, CREATION_LIMITS.nickname),
          bio: '',
        }),
      );
    } catch (error) {
      // 同一账号多标签首次进入可能同时初始化。
      if ((error as { code?: string }).code !== '23505') throw error;
      const [created] = await this.findAll({ where: { accountId } });
      if (!created) throw new ProjectException('主页地址已被使用', 409);
      return this.view(created);
    }
  }

  async save(form: CreationProfileForm) {
    const { accountId } = ContextService.getCurrentAccount();
    const [current] = await this.findAll({ where: { accountId } });
    if (!current) throw new ProjectException('请先打开创作主页', 404);
    if (form.slug === CREATION_INITIAL.slug && accountId !== CREATION_INITIAL.accountId) {
      throw new ProjectException('此主页地址已保留', 409);
    }
    try {
      const saved = await this.update(current.id, {
        slug: form.slug,
        nickname: form.nickname.trim(),
        bio: form.bio.trim(),
      });
      if (!saved) throw new ProjectException('主页不存在', 404);
      return this.view(saved);
    } catch (error) {
      if ((error as { code?: string }).code === '23505')
        throw new ProjectException('主页地址已被使用', 409);
      throw error;
    }
  }

  async visible(condition: { slug: string } | { accountId: number }) {
    const [profile] = await this.findAll({ where: condition, take: 1 });
    if (!profile || !(await this.enabled(profile.accountId))) {
      throw new ProjectException('此主页暂不可访问', 404);
    }
    return { ownerId: profile.accountId, profile: this.view(profile) };
  }

  enabled(accountId: number) {
    return this.access.enabled(accountId);
  }

  private view({ slug, nickname, bio }: CreationProfile) {
    return { slug, nickname, bio };
  }
}
