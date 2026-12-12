import { randomUUID } from 'node:crypto';
import { BaseService, ProjectException } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import type { CreationDocument, CreationIdentity } from '../creation.types';
import { CreationEntry } from '../entity/creation-entry.entity';
import type { CreationFilterForm, CreationMediaForm } from '../form/creation.form';

type FeedScope = { ownerId: number; guest: boolean; drafts: boolean };
type Change = Pick<CreationEntry, 'draft' | 'published' | 'publishedAt' | 'isPublic'>;
type ChangeAction = (current: CreationEntry) => Partial<Change> | null;

@Injectable()
export class CreationEntryService extends BaseService<CreationEntry> {
  constructor(@InjectRepository(CreationEntry) repo: Repository<CreationEntry>) {
    super(repo);
  }

  async timeline(filter: CreationFilterForm, scope: FeedScope) {
    const { pageNum, pageSize, kind, keyword, tag } = filter;
    const column = scope.drafts ? 'entry.draft' : 'entry.published';
    const query = this.entityRepository
      .createQueryBuilder('entry')
      .where('entry.owner_id = :ownerId', { ownerId: scope.ownerId })
      .andWhere(`${column} IS NOT NULL`);
    if (scope.guest) {
      query
        .select(['entry.id', 'entry.shareId', 'entry.published', 'entry.publishedAt'])
        .andWhere('entry.is_public = TRUE');
    }
    if (kind) query.andWhere(`${column}->>'kind' = :kind`, { kind });
    if (tag)
      query.andWhere(`${column} @> CAST(:tags AS jsonb)`, {
        tags: JSON.stringify({ tags: [tag] }),
      });
    if (keyword?.trim()) {
      // 按用户实际可读的标题、标签、段落和说明查询，忽略媒体标识和内部字段。
      query.andWhere(
        `(strpos(lower(${column}->>'title'), lower(:term)) > 0
        OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(${column}->'tags') AS t(value)
          WHERE strpos(lower(t.value), lower(:term)) > 0)
        OR EXISTS (SELECT 1 FROM jsonb_array_elements(${column}->'blocks') AS b(value)
          WHERE strpos(lower(coalesce(b.value->>'text', b.value->>'caption', '')), lower(:term)) > 0))`,
        { term: keyword.trim() },
      );
    }
    const [list, total] = await query
      .orderBy(scope.drafts ? 'entry.updatedAt' : 'entry.publishedAt', 'DESC')
      .addOrderBy('entry.id', 'DESC')
      .skip((pageNum - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { list, total, pageNum, pageSize };
  }

  async draftCount(ownerId: number) {
    return this.entityRepository.count({ where: { ownerId, draft: Not(IsNull()) } });
  }

  async item(shareId: string, ownerId?: number) {
    const [entry] = await this.findAll({
      where:
        ownerId === undefined
          ? { shareId, isPublic: true, published: Not(IsNull()) }
          : { shareId, ownerId },
      select:
        ownerId === undefined
          ? { ownerId: true, shareId: true, published: true, publishedAt: true }
          : undefined,
    });
    if (!entry) throw new ProjectException('内容不存在或未公开', 404);
    return entry;
  }

  async works(ids: string[], ownerId: number, guest: boolean) {
    if (!ids.length) return [];
    const rows = await this.findAll({
      where: {
        ownerId,
        shareId: In(ids),
        published: Not(IsNull()),
        ...(guest ? { isPublic: true } : {}),
      },
      select: { shareId: true, published: true, publishedAt: true, isPublic: true },
    });
    return rows.filter((row) => row.published?.kind === 'work');
  }

  /** 只认已公开文档中的直接素材。文中引用其他作品时，素材始终归属源作品。 */
  async allowsMedia({ mediaKey, ownerId }: CreationMediaForm) {
    return this.entityRepository
      .createQueryBuilder('entry')
      .where('entry.owner_id = :ownerId AND entry.is_public = TRUE', { ownerId })
      .andWhere('entry.published @> CAST(:ref AS jsonb)', {
        ref: JSON.stringify({ blocks: [{ mediaKey }] }),
      })
      .getExists();
  }

  async add(ownerId: number, document: CreationDocument, publish?: boolean) {
    const draft = publish === undefined;
    // 三个字段都是无时区时间戳。统一由应用写入，避免数据库和应用时区不同造成草稿错时。
    const now = new Date();
    return this.create({
      createdAt: now,
      updatedAt: now,
      ownerId,
      shareId: randomUUID(),
      version: 1,
      draft: draft ? document : null,
      published: draft ? null : document,
      publishedAt: draft ? null : now,
      isPublic: publish === true,
    });
  }

  /** 同一行锁内检查作者、版本并使用绑定当前事务的 BaseService 写入。 */
  async change(identity: CreationIdentity, action: ChangeAction) {
    const { ownerId, shareId, version } = identity;
    return this.entityRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(CreationEntry);
      const entry = await repository.findOne({
        where: { ownerId, shareId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!entry) throw new ProjectException('内容不存在或已删除', 404);
      if (entry.version !== version) {
        throw new ProjectException('内容已在其他窗口更新，请保留本次修改并重新打开', 409);
      }
      const patch = action(entry);
      const writer = new CreationEntryService(repository);
      if (!patch) {
        await writer.delete(entry.id);
        return null;
      }
      return writer.update(entry.id, { ...patch, updatedAt: new Date(), version: version + 1 });
    });
  }
}
