import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CreationApi } from '../api/CreationApi';
import {
  kinds,
  limits,
  type CreationDocument,
  type CreationKind,
  type Entry,
  type ItemResult,
  type Profile,
} from '../types';
import { CreationUtil } from '../utils/CreationUtil';
import { Brand, Dialog, Failure, Icon } from '../components/Common';
import { Reading } from '../components/Reading';
import { BlocksEditor } from './BlocksEditor';
import { DraftWriter } from './DraftWriter';
import '../styles/editor.css';

interface Props {
  id?: string;
  accountId: number;
  profile: Profile;
  canPublish: boolean;
  close: (message?: string) => void;
}
export default function Editor(props: Props) {
  const source = useQuery({
    queryKey: ['creation', 'edit', props.accountId, props.id],
    queryFn: () => CreationApi.edit(props.id!),
    enabled: !!props.id,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (props.id && source.isPending) return <div className="cr-pending">正在读取草稿…</div>;
  if (source.isError)
    return (
      <>
        <button className="cr-subtle" onClick={() => props.close()}>
          <Icon name="left" />
          返回主页
        </button>
        <Failure error={source.error} retry={() => void source.refetch()} />
      </>
    );
  return <Writer {...props} source={source.data} />;
}

function Writer({
  accountId,
  profile,
  canPublish,
  source,
  close,
}: Props & { source?: ItemResult }) {
  const entry = source?.item;
  const [doc, setDocument] = useState<CreationDocument>(
    () => entry?.document ?? CreationUtil.newDocument('note'),
  );
  const [tagInput, setTagInput] = useState(doc.tags.join(' '));
  const [works, setWorks] = useState(source?.works ?? {});
  const [writer] = useState(() => new DraftWriter(doc, entry));
  const [visibility, setVisibility] = useState(entry?.isPublic ?? false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hasSavedDraft, setHasSavedDraft] = useState(!!entry?.hasDraft);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [confirm, setConfirm] = useState<'publish' | 'discard'>();
  const current = useRef(doc);
  const abandoned = useRef(false);
  const activeWrites = useRef(0);
  const panel = useRef<HTMLDivElement>(null);
  const disabled = busy || uploading;
  const text = CreationUtil.text(doc);
  const label = visibility ? (entry?.isPublic ? '更新发布' : '公开发布') : '仅自己保存';
  const remember = (work: Entry) => setWorks((prev) => ({ ...prev, [work.id]: work.document }));
  const setDoc = (value: CreationDocument) => {
    current.current = value;
    setDocument(value);
    setChanged(true);
    setError('');
  };
  const persist = async (value: CreationDocument) => {
    activeWrites.current++;
    setSaving(true);
    try {
      const modified = writer.dirty(value);
      await writer.save(value);
      if (modified) setHasSavedDraft(true);
      if (current.current === value) {
        setChanged(false);
        setSaveError('');
      }
      return true;
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : '保存失败，请检查网络后重试');
      return false;
    } finally {
      activeWrites.current--;
      setSaving(activeWrites.current > 0);
    }
  };

  useEffect(() => {
    if (!changed || busy || uploading) return;
    const timer = window.setTimeout(() => void persist(doc), limits.draftDelayMs);
    return () => window.clearTimeout(timer);
  }, [doc, writer, changed, busy, uploading]);

  useEffect(() => {
    const confirmLeave = (e: BeforeUnloadEvent) => {
      if (writer.dirty(current.current) || activeWrites.current > 0 || uploading) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener('beforeunload', confirmLeave);
    return () => window.removeEventListener('beforeunload', confirmLeave);
  }, [writer, uploading]);
  useEffect(
    () => () => {
      if (!abandoned.current) void writer.save(current.current).catch(() => undefined);
    },
    [writer],
  );

  const exit = async () => {
    if (disabled) return;
    setBusy(true);
    const saved = await persist(doc);
    if (saved) {
      abandoned.current = true;
      close(changed ? '草稿已保存' : undefined);
    } else {
      setBusy(false);
      setConfirm('discard');
    }
  };
  const release = async () => {
    setConfirm(undefined);
    const message = CreationUtil.validate(doc, true);
    if (message) {
      setError(message);
      return;
    }
    setBusy(true);
    try {
      await writer.release(doc, visibility ? 'public' : 'private');
      abandoned.current = true;
      close(visibility ? '已公开发布，可以分享了' : '已保存到主页，仅自己可见');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '发布失败，请重试');
      setBusy(false);
    }
  };
  const tryPublish = () => {
    const message = CreationUtil.validate(doc, true);
    if (message) {
      setError(message);
      return;
    }
    if (visibility || entry?.isPublic) setConfirm('publish');
    else void release();
  };
  const changeKind = (kind: CreationKind) => {
    if (doc.kind === kind) return;
    if (
      doc.blocks.some(
        (block) => block.type === 'work' || block.type === 'video' || block.type === 'html',
      )
    ) {
      setError('请先移除不兼容的作品或视频，再切换内容类型。');
      return;
    }
    if (kind === 'note' && doc.title.trim()) {
      setError('随记没有标题，请先将标题移入正文。');
      return;
    }
    if (doc.href) {
      setError('请先清空项目链接，再切换内容类型。');
      return;
    }
    const images = doc.blocks.filter(CreationUtil.isMedia);
    const nextBlocks =
      kind === 'article'
        ? doc.blocks.at(-1)?.type === 'text'
          ? doc.blocks
          : [...doc.blocks, { type: 'text' as const, text: '' }]
        : [{ type: 'text' as const, text }, ...images];
    setDoc({
      kind,
      title: doc.title,
      tags: doc.tags,
      blocks: nextBlocks,
      format: kind === 'work' ? 'gallery' : undefined,
    });
  };
  const showPreview = () => {
    setPreview(!preview);
    requestAnimationFrame(() => panel.current?.scrollIntoView?.({ block: 'start' }));
  };
  const draftState = saveError
    ? '草稿未保存'
    : saving
      ? '正在保存…'
      : changed
        ? '有未保存的修改'
        : hasSavedDraft
          ? '草稿已保存'
          : '';
  const original = entry?.publishedAt ? entry.document.kind : undefined;
  const previewEntry: Entry = {
    id: entry?.id || 'preview',
    document: doc,
    publishedAt: entry?.publishedAt ?? null,
    isPublic: visibility,
  };
  return (
    <div className="cr-editor" ref={panel}>
      <header className="cr-toolbar">
        <Brand />
        <div className="cr-row">
          <small role="status" className={saveError ? 'cr-error' : 'cr-hint'}>
            {draftState}
          </small>
          <button
            className="cr-subtle"
            onClick={exit}
            disabled={disabled}
            aria-label="保存草稿并关闭"
          >
            <Icon name="close" />
            关闭
          </button>
        </div>
      </header>
      <div className="cr-content cr-edit-content">
        {preview ? (
          <>
            <p className="cr-preview-label">
              <Icon name="eye" />
              预览{kinds[doc.kind]} · {visibility ? '公开后可分享' : '仅自己可见'}
            </p>
            <Reading entry={previewEntry} profile={profile} works={works} guest={false} />
          </>
        ) : (
          <fieldset disabled={disabled}>
            <div className="cr-choose" aria-label="内容类型">
              {(Object.keys(kinds) as CreationKind[]).map((kind) => {
                const allowed =
                  !original || kind === original || (original === 'note' && kind === 'article');
                return (
                  allowed && (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={doc.kind === kind}
                      onClick={() => changeKind(kind)}
                    >
                      <Icon name={kind} />
                      {kinds[kind]}
                    </button>
                  )
                );
              })}
            </div>
            {doc.kind !== 'note' && (
              <input
                className="cr-title"
                aria-label="标题"
                placeholder={doc.kind === 'work' ? '作品名称' : '文章标题'}
                maxLength={limits.title}
                value={doc.title}
                onChange={(e) => setDoc({ ...doc, title: e.target.value })}
              />
            )}
            <BlocksEditor
              key={doc.kind}
              accountId={accountId}
              doc={doc}
              works={works}
              setDoc={setDoc}
              remember={remember}
              uploading={setUploading}
              error={setError}
            />
            <div className="cr-tag-editor cr-row">
              <span>#</span>
              <input
                aria-label="标签"
                placeholder="添加标签，用空格分开"
                value={tagInput}
                maxLength={200}
                onChange={(e) => {
                  setTagInput(e.target.value);
                  setDoc({ ...doc, tags: CreationUtil.parseTags(e.target.value) });
                }}
              />
              <small className="cr-hint">{text.length} 字</small>
            </div>
          </fieldset>
        )}
      </div>
      <footer className="cr-editor-bottom">
        {(error || saveError) && (
          <div className="cr-error" role="alert">
            {error || saveError}
            {saveError && (
              <button className="cr-subtle" disabled={disabled} onClick={() => void persist(doc)}>
                重试保存
              </button>
            )}
          </div>
        )}
        <div className="cr-row cr-between">
          {canPublish ? (
            <label className="cr-publish cr-row" title="开启后对所有访客公开">
              <input
                type="checkbox"
                role="switch"
                aria-label="公开分享"
                checked={visibility}
                disabled={disabled}
                onChange={(e) => setVisibility(e.target.checked)}
              />
              <span>{visibility ? '公开' : '仅自己'}</span>
            </label>
          ) : (
            <span className="cr-hint">
              <Icon name="lock" /> {visibility ? '仅可存草稿' : '仅自己'}
            </span>
          )}
          <div className="cr-row">
            <button className="cr-secondary" disabled={disabled} onClick={showPreview}>
              <Icon name={preview ? 'edit' : 'eye'} />
              {preview ? '返回编辑' : '预览'}
            </button>
            {(!entry?.isPublic || canPublish) && (
              <button className="cr-primary" disabled={disabled} onClick={tryPublish}>
                {busy ? '保存中…' : label}
              </button>
            )}
          </div>
        </div>
      </footer>
      {confirm === 'publish' && (
        <Dialog title={label} close={() => setConfirm(undefined)}>
          <p>
            {visibility
              ? '发布后，任何人都可以从主页和分享链接查看这篇内容。'
              : '转为仅自己可见后，旧的分享链接和作品引用将失效。'}
          </p>
          <div className="cr-row cr-end cr-dialog-actions">
            <button className="cr-secondary" onClick={() => setConfirm(undefined)}>
              取消
            </button>
            <button className="cr-primary" onClick={release}>
              确认{visibility ? '发布' : '转为私密'}
            </button>
          </div>
        </Dialog>
      )}
      {confirm === 'discard' && (
        <Dialog title="草稿未能保存" close={() => setConfirm(undefined)}>
          <p>{saveError}。直接离开将丢失本次未保存的修改。</p>
          <div className="cr-row cr-end">
            <button className="cr-secondary" onClick={() => setConfirm(undefined)}>
              继续编辑
            </button>
            <button
              className="cr-danger"
              onClick={() => {
                abandoned.current = true;
                close();
              }}
            >
              放弃未保存的修改
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
