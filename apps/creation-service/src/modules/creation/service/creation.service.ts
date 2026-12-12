import { ContextService, ProjectException } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';
import { CREATION_PERMISSION } from '../../../constants/creation.constants';
import type { CreationDocument } from '../creation.types';
import type { CreationEntry } from '../entity/creation-entry.entity';
import type {
  CreationMediaForm,
  CreationOwnerFeedForm,
  CreationPublicFeedForm,
  CreationSaveForm,
  CreationVersionForm,
  CreationVisibilityForm,
} from '../form/creation.form';
import { CreationDocumentUtil } from '../utils/creation-document.util';
import { CreationContentService } from './creation-content.service';
import { CreationEntryService } from './creation-entry.service';
import { CreationProfileService } from './creation-profile.service';

@Injectable()
export class CreationService {
  constructor(
    private readonly entries: CreationEntryService,
    private readonly profiles: CreationProfileService,
    private readonly content: CreationContentService,
  ) {}

  async mine(query: CreationOwnerFeedForm) {
    const ownerId = ContextService.getCurrentAccount().accountId;
    const drafts = query.view === 'draft';
    const [page, draftCount] = await Promise.all([
      this.entries.timeline(query, { ownerId, guest: false, drafts }),
      this.entries.draftCount(ownerId),
    ]);
    const list = page.list.map((entry) => this.ownerItem(entry, drafts));
    const works = await this.references(
      list.map((item) => item.document),
      ownerId,
      false,
    );
    return { ...page, draftCount, list, works };
  }

  async edit(id: string) {
    const ownerId = ContextService.getCurrentAccount().accountId;
    const entry = await this.entries.item(id, ownerId);
    const item = this.ownerItem(entry, entry.draft !== null);
    return { item, works: await this.references([item.document], ownerId, false) };
  }

  async publicFeed(query: CreationPublicFeedForm) {
    const { ownerId, profile } = await this.profiles.visible({ slug: query.slug });
    const page = await this.entries.timeline(query, { ownerId, guest: true, drafts: false });
    const works = await this.references(
      page.list.map((entry) => entry.published!),
      ownerId,
      true,
    );
    return {
      ...page,
      profile,
      list: page.list.map((entry) => this.guestItem(entry, works)),
      works,
    };
  }

  async allowsMedia(query: CreationMediaForm) {
    return (await this.profiles.enabled(query.ownerId)) && this.entries.allowsMedia(query);
  }

  async publicItem(id: string) {
    const entry = await this.entries.item(id);
    const { profile, ownerId } = await this.profiles.visible({ accountId: entry.ownerId });
    const works = await this.references([entry.published!], ownerId, true);
    return { profile, item: this.guestItem(entry, works), works };
  }

  async save(form: CreationSaveForm, publish?: boolean) {
    const ownerId = ContextService.getCurrentAccount().accountId;
    if (Boolean(form.id) !== form.version > 0) throw new ProjectException('内容版本无效', 400);
    if (publish) this.requirePublication();
    const document = CreationDocumentUtil.normalize(form.document);
    await this.content.validate(document, ownerId, publish);
    const entry = form.id
      ? await this.entries.change(
          this.identity({ id: form.id, version: form.version }),
          (current) => {
            // 一条已发布作品的永久链接不允许改成文章，避免产生循环引用。
            const original = current.published;
            if (
              original &&
              original.kind !== document.kind &&
              !(original.kind === 'note' && document.kind === 'article')
            ) {
              throw new ProjectException('仅支持将随记转为文章', 400);
            }
            if (publish === undefined) return { draft: document };
            if (current.isPublic) this.requirePublication();
            return {
              draft: null,
              published: document,
              publishedAt: current.publishedAt ?? new Date(),
              isPublic: publish,
            };
          },
        )
      : await this.entries.add(ownerId, document, publish);
    if (!entry) throw new ProjectException('保存失败，请重试', 409);
    return { id: entry.shareId, version: entry.version };
  }

  async visibility(form: CreationVisibilityForm) {
    const identity = this.identity(form);
    const visible = form.visibility === 'public';
    if (visible) {
      const entry = await this.entries.item(form.id, identity.ownerId);
      if (!entry.published) throw new ProjectException('请先发布草稿', 400);
      await this.content.validate(entry.published, identity.ownerId, true);
    }
    await this.entries.change(identity, (current) => {
      if (!current.published) throw new ProjectException('请先发布草稿', 400);
      return { isPublic: visible };
    });
    return true;
  }

  async remove(form: CreationVersionForm, draftOnly: boolean) {
    await this.entries.change(this.identity(form), (entry) => {
      if (draftOnly) {
        if (!entry.draft) throw new ProjectException('草稿不存在', 404);
        if (entry.published) return { draft: null };
      }
      if (entry.isPublic) this.requirePublication();
      return null;
    });
    return true;
  }

  private identity({ id, version }: CreationVersionForm) {
    return { ownerId: ContextService.getCurrentAccount().accountId, shareId: id, version };
  }

  private requirePublication() {
    if (
      !ContextService.getCurrentAccount().permissionCodes?.includes(CREATION_PERMISSION.publish)
    ) {
      throw new ProjectException('缺少公开发布权限', 403);
    }
  }

  private ownerItem(entry: CreationEntry, draft: boolean) {
    return {
      id: entry.shareId,
      version: entry.version,
      isPublic: entry.isPublic,
      hasDraft: Boolean(entry.draft),
      updatedAt: entry.updatedAt,
      publishedAt: entry.publishedAt,
      document: (draft ? entry.draft : entry.published)!,
    };
  }

  private guestItem(entry: CreationEntry, works: Record<string, CreationDocument>) {
    const document = entry.published!;
    return {
      id: entry.shareId,
      publishedAt: entry.publishedAt,
      document: {
        ...document,
        blocks: document.blocks.map((block) =>
          block.type === 'work' && !works[block.workId] ? { type: 'unavailable' as const } : block,
        ),
      },
    };
  }

  private async references(documents: CreationDocument[], ownerId: number, guest: boolean) {
    const ids = CreationDocumentUtil.workIds(documents);
    const rows = await this.entries.works(ids, ownerId, guest);
    return Object.fromEntries(rows.map((row) => [row.shareId, row.published!]));
  }
}
