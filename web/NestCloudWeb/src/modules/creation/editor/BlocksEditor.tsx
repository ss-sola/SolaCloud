import { useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { CreationApi } from '../api/CreationApi';
import { Icon } from '../components/Common';
import { Film, Picture } from '../components/Media';
import {
  formats,
  limits,
  mediaAccept,
  type AssetKind,
  type Block,
  type CreationDocument,
  type Entry,
  type WorkFormat,
  type Works,
} from '../types';
import { CreationUtil } from '../utils/CreationUtil';
import { WorkPicker } from './WorkPicker';

const formatNames = Object.keys(formats) as WorkFormat[];
const formatHints: Record<WorkFormat, string> = {
  gallery: '添加照片，读者可以逐张翻看。',
  video: '上传 MP4 或 WebM 视频，最大 100 MB。',
  compare: '依次添加左图和右图，读者可以拖动分界线。',
  link: '读者可以在新窗口中打开项目。',
  html: '上传不依赖外部资源的单文件 HTML，最大 1 MB。读者点击后才会运行。',
  clock: '内置山色时钟。读者可以调整时间，观察山林从清晨到夜晚的变化。',
  weights: '内置权重实验室。读者可以调整三个节点的权重，模拟 1,000 次请求。',
};

interface Props {
  accountId: number;
  doc: CreationDocument;
  works: Works;
  setDoc: (value: CreationDocument) => void;
  remember: (work: Entry) => void;
  uploading: (value: boolean) => void;
  error: (message: string) => void;
}

type UploadTarget = { type: AssetKind; index?: number; limit: number };

function Paragraph({
  text,
  placeholder,
  label,
  change,
  focus,
}: {
  text: string;
  placeholder: string;
  label: string;
  change: (text: string) => void;
  focus: (offset: number) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = el.scrollHeight + 'px';
    }
  }, [text]);
  return (
    <textarea
      ref={ref}
      className="cr-paragraph"
      aria-label={label}
      placeholder={placeholder}
      rows={1}
      maxLength={limits.text}
      value={text}
      onFocus={(e) => focus(e.currentTarget.selectionEnd)}
      onSelect={(e) => focus(e.currentTarget.selectionEnd)}
      onBlur={(e) => focus(e.currentTarget.selectionEnd)}
      onKeyUp={(e) => focus(e.currentTarget.selectionEnd)}
      onPointerUp={(e) => focus(e.currentTarget.selectionEnd)}
      onChange={(e) => {
        focus(e.target.selectionEnd);
        change(e.target.value);
      }}
    />
  );
}

export function BlocksEditor({ accountId, doc, works, setDoc, remember, uploading, error }: Props) {
  const [picker, setPicker] = useState<{ index?: number }>();
  const [progress, setProgress] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<UploadTarget>({ type: 'image', limit: 1 });
  const { blocks, kind, format } = doc;
  const article = kind === 'article';
  const isWork = kind === 'work';
  const first = blocks.findIndex((b) => b.type === 'text');
  const active = blocks[first];
  const caret = useRef({ index: first, offset: active?.type === 'text' ? active.text.length : 0 });
  const files = blocks.filter(CreationUtil.isMedia);
  const mediaType = format === 'video' || format === 'html' ? format : 'image';
  const fileLimit =
    format === 'compare' ? 2 : format === 'video' || format === 'html' ? 1 : limits.files;
  const canUpload = !isWork || ['gallery', 'compare', 'video', 'html'].includes(format!);

  const patch = (next: Block[]) => setDoc({ ...doc, blocks: next });
  const replace = (index: number, block: Block) =>
    patch(blocks.map((old, i) => (i === index ? block : old)));
  const insert = (items: Block[], index?: number) => {
    if (index !== undefined) return replace(index, items[0]);
    if (!article) return patch([...blocks, ...items]);
    const next = CreationUtil.insert(blocks, items, caret.current);
    if (next.length > limits.blocks) return error('每篇最多 80 个内容块');
    const at = next.indexOf(items.at(-1)!) + 1;
    caret.current = { index: at, offset: 0 };
    patch(next);
  };
  const request = (type: AssetKind, index?: number) => {
    const limit =
      index !== undefined ? 1 : article && type === 'video' ? 1 : fileLimit - files.length;
    if (limit <= 0 || (files.length >= limits.files && index === undefined))
      return error('已达到当前素材数量上限');
    const el = input.current;
    if (!el) return;
    target.current = { type, index, limit };
    el.accept = mediaAccept[type];
    el.multiple = limit > 1;
    el.value = '';
    el.click();
  };
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    if (!selected.length) return;
    const { type, index, limit } = target.current;
    if (selected.length > limit) return error(`此次最多还可以添加 ${limit} 个文件`);
    error('');
    uploading(true);
    const results: Block[] = [];
    try {
      for (const file of selected) {
        setProgress(`正在上传 ${results.length + 1} / ${selected.length}`);
        const result = await CreationApi.upload(file, type);
        const old = index === undefined ? undefined : blocks[index];
        results.push({ ...result, caption: old && 'caption' in old ? old.caption : undefined });
      }
    } catch (reason) {
      error(reason instanceof Error ? reason.message : '素材上传失败，请重试');
    } finally {
      if (results.length) insert(results, index);
      uploading(false);
      setProgress('');
    }
  };
  const selectWork = (entry: Entry) => {
    const old = picker?.index === undefined ? undefined : blocks[picker.index];
    remember(entry);
    insert(
      [
        {
          type: 'work',
          workId: entry.id,
          caption: old && 'caption' in old ? old.caption : undefined,
        },
      ],
      picker?.index,
    );
    setPicker(undefined);
  };
  const changeFormat = (next: WorkFormat) => {
    if (format === next) return;
    if (
      files.length &&
      (!['gallery', 'compare'].includes(next) ||
        files.some((f) => f.type !== 'image') ||
        (next === 'compare' && files.length > 2))
    ) {
      return error('请先移除与新展示方式不符的素材。');
    }
    error('');
    setDoc({ ...doc, format: next, href: next === 'link' ? doc.href || '' : undefined });
  };
  const move = (index: number, by: number) => {
    const next = CreationUtil.move(blocks, index, by);
    const focused = next.indexOf(blocks[caret.current.index]);
    caret.current.index = focused;
    patch(next);
  };
  const remove = (index: number) => {
    const next = blocks.filter((_, i) => i !== index);
    if (!next.some((block) => block.type === 'text')) next.push({ type: 'text', text: '' });
    caret.current = { index: next.findIndex((b) => b.type === 'text'), offset: 0 };
    patch(next);
  };
  const controls = (index: number, block: Block) => {
    const text = block.type === 'text';
    return (
      <div className="cr-block-actions">
        {!text && (
          <button
            type="button"
            aria-label="替换素材"
            title="替换"
            onClick={() => {
              if (block.type === 'work') setPicker({ index });
              else if (CreationUtil.isMedia(block)) request(block.type, index);
            }}
          >
            <Icon name="repeat" size={15} />
          </button>
        )}
        <button
          type="button"
          aria-label="上移"
          title="上移"
          disabled={index <= (article ? 0 : 1)}
          onClick={() => move(index, -1)}
        >
          <Icon name="up" size={15} />
        </button>
        <button
          type="button"
          aria-label="下移"
          title="下移"
          disabled={index === blocks.length - 1}
          onClick={() => move(index, 1)}
        >
          <Icon name="down" size={15} />
        </button>
        <button
          type="button"
          aria-label={text ? '移除空段落' : '移除素材'}
          title="移除"
          disabled={text && !!block.text}
          onClick={() => remove(index)}
        >
          <Icon name="close" size={16} />
        </button>
      </div>
    );
  };
  const renderBlock = (block: Block, i: number) => {
    if (block.type === 'text') {
      const placeholder = article
        ? i === 0
          ? '写下开头，或用 Markdown 排版…'
          : '继续写下一段…'
        : isWork
          ? '写一段创作手记，聊聊作品背后的故事…'
          : '此刻想记录什么？';
      return (
        <div className="cr-text-block" key={i}>
          {article && blocks.length > 1 && controls(i, block)}
          <Paragraph
            label={article ? '正文段落 ' + (i + 1) : isWork ? '创作手记' : '随记正文'}
            text={block.text}
            placeholder={placeholder}
            change={(text) => replace(i, { type: 'text', text })}
            focus={(offset) => {
              caret.current = { index: i, offset };
            }}
          />
        </div>
      );
    }
    if (block.type === 'unavailable') return null;
    const isWorkBlock = block.type === 'work';
    return (
      <div key={i} className="cr-edit-media">
        {controls(i, block)}
        {isWorkBlock ? (
          <div className="cr-embed-label">
            <Icon name="work" />
            {works[block.workId]?.title || '原作品已移除，请替换或删除'}
          </div>
        ) : block.type === 'image' ? (
          <Picture guest={false} block={block} />
        ) : block.type === 'video' ? (
          <Film guest={false} block={block} />
        ) : (
          <div className="cr-embed-label">
            <Icon name="html" />
            交互页面已上传
          </div>
        )}
        {(article || (isWork && format !== 'html')) && (
          <input
            value={block.caption ?? ''}
            aria-label="素材说明"
            maxLength={limits.caption}
            placeholder={
              format === 'compare' ? (i === 1 ? '左图说明' : '右图说明') : '添加说明（选填）'
            }
            onChange={(e) => replace(i, { ...block, caption: e.target.value })}
          />
        )}
      </div>
    );
  };

  return (
    <>
      <input type="file" hidden ref={input} aria-label="选择上传文件" onChange={upload} />
      {isWork && (
        <section className="cr-formats">
          <h3>展示方式</h3>
          <div>
            {formatNames.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={value === format}
                onClick={() => changeFormat(value)}
              >
                <Icon name={value === 'gallery' ? 'image' : value} />
                {formats[value]}
              </button>
            ))}
          </div>
          <p className="cr-hint">{formatHints[format!]}</p>
          {format === 'link' && (
            <input
              type="url"
              className="cr-field"
              placeholder="https://"
              aria-label="项目地址"
              value={doc.href ?? ''}
              maxLength={2048}
              onChange={(e) => setDoc({ ...doc, href: e.target.value })}
            />
          )}
        </section>
      )}
      {article && (
        <>
          <div className="cr-insert cr-row">
            <button type="button" onClick={() => request('image')}>
              <Icon name="image" />
              图片
            </button>
            <button type="button" onClick={() => request('video')}>
              <Icon name="video" />
              视频
            </button>
            <button type="button" onClick={() => setPicker({})}>
              <Icon name="work" />
              插入作品
            </button>
            <button
              type="button"
              onClick={() => {
                if (blocks.length >= limits.blocks) return error('每篇最多 80 个内容块');
                caret.current = { index: blocks.length, offset: 0 };
                patch([...blocks, { type: 'text', text: '' }]);
              }}
            >
              <Icon name="text" />
              段落
            </button>
          </div>
          <p className="cr-hint cr-insert-tip">
            在光标处插入。支持 Markdown 标题、加粗、引用、列表、链接和代码。
          </p>
        </>
      )}
      {progress && (
        <p role="status" className="cr-progress">
          {progress}
        </p>
      )}
      {article ? (
        <div className="cr-edit-article">{blocks.map(renderBlock)}</div>
      ) : (
        <>
          {!isWork &&
            blocks.map((block, i) => (block.type === 'text' ? renderBlock(block, i) : null))}
          {canUpload && (
            <div className="cr-upload">
              {!!files.length && (
                <div className={'cr-upload-items cr-upload-' + mediaType}>
                  {blocks.map((block, i) => (block.type !== 'text' ? renderBlock(block, i) : null))}
                </div>
              )}
              {files.length < fileLimit && (
                <button type="button" className="cr-subtle" onClick={() => request(mediaType)}>
                  <Icon name={mediaType} />
                  {mediaType === 'image'
                    ? '添加图片'
                    : mediaType === 'video'
                      ? '上传视频'
                      : '上传 HTML'}{' '}
                  {fileLimit > 1 && (
                    <small>
                      {files.length} / {fileLimit}
                    </small>
                  )}
                </button>
              )}
            </div>
          )}
          {isWork &&
            blocks.map((block, i) => (block.type === 'text' ? renderBlock(block, i) : null))}
        </>
      )}
      {picker && (
        <WorkPicker accountId={accountId} select={selectWork} close={() => setPicker(undefined)} />
      )}
    </>
  );
}
