import {
  limits,
  type Block,
  type CreationDocument,
  type CreationKind,
  type MediaBlock,
} from '../types';

export class CreationUtil {
  static home(slug: string) {
    return '/u/' + encodeURIComponent(slug);
  }
  static link(id: string) {
    return '/p/' + encodeURIComponent(id);
  }

  static newDocument(kind: CreationKind): CreationDocument {
    return {
      kind,
      title: '',
      tags: [],
      blocks: [{ type: 'text', text: '' }],
      ...(kind === 'work' ? { format: 'gallery' as const } : {}),
    };
  }

  static isMedia(block: Block): block is MediaBlock {
    return 'mediaKey' in block;
  }

  static text(doc: CreationDocument) {
    return doc.blocks
      .flatMap((b) => (b.type === 'text' ? [b.text] : []))
      .join('\n')
      .trim();
  }

  static summary(doc: CreationDocument) {
    return this.text(doc)
      .replace(/[#>*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 138);
  }

  static date(value?: string | null) {
    if (!value) return '';
    const d = new Date(value);
    return d.toLocaleString('zh-CN', {
      year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  static safeLink(href?: string) {
    if (!href) return undefined;
    try {
      const url = new URL(href);
      if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password)
        return url.href;
    } catch {
      return undefined;
    }
  }

  static parseTags(text: string) {
    return [
      ...new Set(
        text
          .split(/[，,#、\s]+/)
          .map((t) => t.trim())
          .filter(Boolean),
      ),
    ];
  }

  static validate(doc: CreationDocument, release: boolean) {
    if (doc.tags.length > limits.tags || doc.tags.some((tag) => tag.length > limits.tag))
      return '最多 8 个标签，每个不超过 24 字';
    if (doc.blocks.length > limits.blocks || doc.blocks.filter(this.isMedia).length > limits.files)
      return '每篇最多 80 个内容块，含 30 个素材';
    if (new TextEncoder().encode(JSON.stringify(doc)).length > limits.documentBytes)
      return '内容过长，请分篇保存';
    if (!release) return '';
    if (doc.kind !== 'note' && !doc.title.trim()) return '请填写标题';
    const media = doc.blocks.filter(this.isMedia);
    if (doc.kind !== 'work') {
      return !this.text(doc) && !doc.blocks.some((block) => block.type !== 'text')
        ? '请先写点内容'
        : '';
    }
    switch (doc.format) {
      case 'gallery':
        return media.length ? '' : '请添加至少一张图片';
      case 'compare':
        return media.length === 2 ? '' : '请依次添加两张对比图';
      case 'video':
        return media.length === 1 ? '' : '请添加一段视频';
      case 'html':
        return media.length === 1 ? '' : '请添加单文件 HTML';
      case 'link':
        return this.safeLink(doc.href) ? '' : '请填写完整的 HTTP 或 HTTPS 地址';
      default:
        return '';
    }
  }

  /** 在光标处拆段，保持选区中的原文与之后的内容顺序。 */
  static insert(blocks: Block[], insertion: Block[], caret: { index: number; offset: number }) {
    const { index, offset } = caret;
    const current = blocks[index];
    if (current?.type !== 'text')
      return [...blocks, ...insertion, { type: 'text' as const, text: '' }];
    const before = { type: 'text' as const, text: current.text.slice(0, offset) };
    const after = { type: 'text' as const, text: current.text.slice(offset) };
    return [...blocks.slice(0, index), before, ...insertion, after, ...blocks.slice(index + 1)];
  }

  static move<T>(items: T[], from: number, delta: number) {
    const next = [...items];
    if (from + delta < 0 || from + delta >= items.length) return next;
    next.splice(from + delta, 0, ...next.splice(from, 1));
    return next;
  }
}
