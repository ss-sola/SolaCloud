import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CreationApi } from '../api/CreationApi';
import type { Entry, Profile } from '../types';
import { Dialog, Icon } from './Common';

export function ProfileDialog({
  profile,
  close,
  done,
}: {
  profile: Profile;
  close: () => void;
  done: (result: Profile) => void;
}) {
  const [form, setForm] = useState(profile);
  const save = useMutation({ mutationFn: () => CreationApi.profile(form), onSuccess: done });
  return (
    <Dialog title="编辑主页" close={close} busy={save.isPending}>
      <form
        className="cr-form"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <label>
          昵称
          <input
            className="cr-field"
            value={form.nickname}
            maxLength={48}
            required
            onChange={(e) => setForm({ ...form, nickname: e.target.value })}
          />
        </label>
        <label>
          个人简介
          <textarea
            className="cr-field"
            rows={3}
            value={form.bio}
            maxLength={180}
            placeholder="介绍一下自己和喜欢记录的事"
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
          />
        </label>
        <label>
          主页地址
          <span className="cr-url-row">
            <span>/u/</span>
            <input
              className="cr-field"
              value={form.slug}
              required
              maxLength={40}
              pattern="[a-z0-9]([a-z0-9\-]{0,38}[a-z0-9])?"
              onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase() })}
            />
          </span>
        </label>
        <p className="cr-hint">
          {form.slug !== profile.slug
            ? '更改后旧主页地址将失效，单篇分享链接保持不变。'
            : '可使用小写字母、数字和中间的短横线。主页资料对外公开。'}
        </p>
        {save.isError && (
          <div className="cr-error" role="alert">
            {save.error.message}
          </div>
        )}
        <div className="cr-row cr-end">
          <button type="button" className="cr-secondary" onClick={close}>
            取消
          </button>
          <button disabled={!form.nickname.trim() || save.isPending} className="cr-primary">
            {save.isPending ? '保存中…' : '保存资料'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function ActionsDialog({
  entry,
  draft,
  edit,
  close,
  done,
  canPublish,
}: {
  entry: Entry;
  draft: boolean;
  edit: () => void;
  close: () => void;
  done: (msg: string) => void;
  canPublish: boolean;
}) {
  const [action, setAction] = useState<'remove' | 'visibility'>();
  const removeLabel = draft ? '删除草稿' : '删除内容';
  const visibleLabel = entry.isPublic ? '转为仅自己可见' : '公开分享';
  const name = action === 'remove' ? removeLabel : visibleLabel;
  const request = useMutation({
    mutationFn: () => {
      const identity = { id: entry.id, version: entry.version! };
      return action === 'remove'
        ? CreationApi.remove(identity, draft)
        : CreationApi.visibility(identity, entry.isPublic ? 'private' : 'public');
    },
    onSuccess: () =>
      done(
        action === 'remove' ? '已删除' : entry.isPublic ? '已转为仅自己可见' : '已公开，可以分享了',
      ),
  });
  const prompt =
    action === 'remove'
      ? draft && entry.publishedAt
        ? '仅删除未发布的修改，已发布版本将保留。'
        : '删除后无法恢复。分享链接及文中对它的引用也会失效。'
      : entry.isPublic
        ? '访客将无法打开原链接，文章内引用的这件作品也将不再显示。'
        : '主页和分享链接将显示当前已发布版本，尚未发布的草稿仍然只对自己可见。';
  return (
    <Dialog title={action ? name : '内容操作'} close={close} busy={request.isPending}>
      {!action ? (
        <div className="cr-options">
          <button onClick={edit}>
            <Icon name="edit" />
            {draft || entry.hasDraft ? '继续编辑草稿' : '编辑内容'}
          </button>
          {!draft && canPublish && (
            <button onClick={() => setAction('visibility')}>
              <Icon name={entry.isPublic ? 'lock' : 'globe'} />
              {visibleLabel}
            </button>
          )}
          {(draft || !entry.isPublic || canPublish) && (
            <button className="cr-red" onClick={() => setAction('remove')}>
              <Icon name="trash" />
              {removeLabel}
            </button>
          )}
        </div>
      ) : (
        <>
          <p>{prompt}</p>
          {request.isError && (
            <p className="cr-error" role="alert">
              {request.error.message}
            </p>
          )}
          <div className="cr-row cr-end cr-dialog-actions">
            <button className="cr-secondary" disabled={request.isPending} onClick={close}>
              取消
            </button>
            <button
              className={action === 'remove' ? 'cr-danger' : 'cr-primary'}
              disabled={request.isPending}
              onClick={() => request.mutate()}
            >
              {name}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
