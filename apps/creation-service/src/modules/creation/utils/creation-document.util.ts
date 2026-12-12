import { ProjectException } from '@nest-cloud/sdk';
import { CREATION_LIMITS as LIMIT } from '../../../constants/creation.constants';
import type { CreationBlock, CreationDocument } from '../creation.types';
import type { CreationDocumentForm } from '../form/creation.form';

/** 逐类型投影，不能把多余的 mediaKey 或 HTML 字段带进公开授权条件。 */
export class CreationDocumentUtil {
  static normalize(input: CreationDocumentForm): CreationDocument {
    if (Array.isArray(input) || !Array.isArray(input.blocks))
      throw new ProjectException('文档格式错误', 400);
    const blocks: CreationBlock[] = input.blocks.map((block): CreationBlock => {
      if (block.type === 'text' && typeof block.text === 'string') {
        return { type: 'text', text: block.text };
      }
      const caption = block.caption?.trim() || undefined;
      if (block.type === 'work' && block.workId) {
        return { type: 'work', workId: block.workId.toLowerCase(), caption };
      }
      if (['image', 'video', 'html'].includes(block.type) && block.mediaKey) {
        return {
          type: block.type as 'image' | 'video' | 'html',
          mediaKey: block.mediaKey.toLowerCase(),
          caption,
        };
      }
      throw new ProjectException('正文中存在无效内容块', 400);
    });
    const document: CreationDocument = {
      kind: input.kind,
      title: input.title.trim(),
      tags: [
        ...new Set(input.tags.map((tag) => tag.trim().replace(/^#+/, '').trim()).filter(Boolean)),
      ],
      blocks,
    };
    if (input.kind === 'work') {
      if (!input.format) throw new ProjectException('请选择作品展示方式', 400);
      document.format = input.format;
      if (input.format === 'link') document.href = input.href?.trim() || '';
    }
    if (Buffer.byteLength(JSON.stringify(document)) > LIMIT.documentBytes) {
      throw new ProjectException('正文过长，请将文章拆分后保存', 400);
    }
    return document;
  }

  static workIds(documents: CreationDocument[]) {
    return [
      ...new Set(
        documents.flatMap((doc) =>
          doc.blocks.flatMap((block) => (block.type === 'work' ? [block.workId] : [])),
        ),
      ),
    ];
  }

  static isHttpLink(value?: string) {
    if (!value || !URL.canParse(value)) return false;
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
  }
}
