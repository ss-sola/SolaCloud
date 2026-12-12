import { Injectable } from '@nestjs/common';
import { ProjectException } from '@nest-cloud/sdk';
import { CreationFileClient } from '../../../client/creation-file.client';
import { CREATION_LIMITS as LIMIT } from '../../../constants/creation.constants';
import type { CreationDocument } from '../creation.types';
import { CreationDocumentUtil } from '../utils/creation-document.util';
import { CreationEntryService } from './creation-entry.service';

@Injectable()
export class CreationContentService {
  constructor(
    private readonly files: CreationFileClient,
    private readonly entries: CreationEntryService,
  ) {}

  async validate(doc: CreationDocument, ownerId: number, publish?: boolean) {
    const releasing = publish !== undefined;
    const media = doc.blocks.filter((block) => 'mediaKey' in block);
    const references = CreationDocumentUtil.workIds([doc]);
    if (media.length > LIMIT.media) throw new ProjectException('单篇素材数量超过限制', 400);
    if (references.length && doc.kind !== 'article')
      throw new ProjectException('仅文章可引用作品', 400);
    if (doc.kind === 'note' && media.some((block) => block.type !== 'image')) {
      throw new ProjectException('随记仅支持文字和图片，可转为文章', 400);
    }
    if (doc.kind !== 'work' && media.some((block) => block.type === 'html')) {
      throw new ProjectException('互动页面请作为作品发布后引用', 400);
    }
    if (releasing) this.validateRelease(doc);
    if (media.length) {
      const keys = [...new Set(media.map((block) => block.mediaKey))];
      const result = await this.files.lookup({ ownerId, keys });
      if (result.code !== 200 || !Array.isArray(result.data))
        throw new ProjectException('素材暂时无法校验', 503);
      const types = new Map(result.data.map((row) => [row.mediaKey, row.type]));
      if (media.some((block) => types.get(block.mediaKey) !== block.type)) {
        throw new ProjectException('素材不存在、类型不匹配或无权使用', 400);
      }
    }
    if (references.length && releasing) {
      const works = await this.entries.works(references, ownerId, publish === true);
      if (works.length !== references.length) {
        throw new ProjectException(
          publish ? '请先公开引用的作品，或移除无效引用' : '请移除已失效的作品引用',
          400,
        );
      }
    }
  }

  private validateRelease(doc: CreationDocument) {
    const hasText = doc.blocks.some((block) => block.type === 'text' && block.text.trim());
    const media = doc.blocks.filter((block) => 'mediaKey' in block);
    if (doc.kind !== 'note' && !doc.title) throw new ProjectException('请填写标题', 400);
    if (doc.kind !== 'work') {
      if (!hasText && !doc.blocks.some((block) => block.type !== 'text')) {
        throw new ProjectException('请先写点内容', 400);
      }
      return;
    }
    const images = media.filter((block) => block.type === 'image');
    switch (doc.format) {
      case 'gallery':
        if (!images.length || images.length !== media.length)
          throw new ProjectException('摄影集至少需要一张图片', 400);
        break;
      case 'compare':
        if (images.length !== 2 || media.length !== 2)
          throw new ProjectException('滑动对比需要两张图片', 400);
        break;
      case 'video':
      case 'html':
        if (media.length !== 1 || media[0].type !== doc.format)
          throw new ProjectException('请上传对应的作品文件', 400);
        break;
      case 'link':
        if (!CreationDocumentUtil.isHttpLink(doc.href))
          throw new ProjectException('请输入有效的 HTTP 或 HTTPS 项目地址', 400);
        if (media.length) throw new ProjectException('项目链接不支持上传附件', 400);
        break;
      case 'clock':
      case 'weights':
        if (media.length) throw new ProjectException('内置互动作品不支持上传附件', 400);
        break;
      default:
        throw new ProjectException('请选择作品类型', 400);
    }
  }
}
