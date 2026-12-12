import { useEffect, useState, type ReactNode } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CreationApi } from '../api/CreationApi';
import {
  kinds,
  type CreationKind,
  type Entry,
  type Filter,
  type Profile,
  type Works,
} from '../types';
import { CreationUtil } from '../utils/CreationUtil';
import { Avatar, Brand, Failure, Icon, Scene, Share, usePublicTitle } from './Common';
import { Meta, Tags } from './Reading';
import { Grid, Picture } from './Media';
import { WorkCover } from './WorkStage';

export interface AuthorActions {
  accountId: number;
  profile: Profile;
  write?: (entry?: Entry) => void;
  profileEdit?: () => void;
  actions?: (entry: Entry, draft: boolean) => void;
  read: (entry: Entry, works: Works) => void;
}

const tabs = ['all', 'note', 'article', 'work'] as const;

export function Feed({ owner, slug }: { owner?: AuthorActions; slug?: string }) {
  const [tab, setTab] = useState<'all' | CreationKind>('all');
  const [drafts, setDrafts] = useState(false);
  const [search, setSearch] = useState(false);
  const [input, setInput] = useState('');
  const [keyword, setKeyword] = useState('');
  const [tag, setTag] = useState('');
  const guest = !owner;
  useEffect(() => {
    const timeout = window.setTimeout(() => setKeyword(input.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [input]);
  const filter: Filter = {
    kind: tab === 'all' ? undefined : tab,
    view: drafts ? 'draft' : undefined,
    tag: tag || undefined,
    keyword: keyword || undefined,
  };
  const feed = useInfiniteQuery({
    queryKey: ['creation', guest ? 'public' : 'mine', slug ?? owner?.accountId, filter],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => CreationApi.feed(pageParam, filter, slug),
    getNextPageParam: (last) =>
      last.pageNum * last.pageSize < last.total ? last.pageNum + 1 : undefined,
    retry: false,
    gcTime: 0,
    enabled: Boolean(slug || owner),
  });
  const first = feed.data?.pages[0];
  const [loadedProfile, setLoadedProfile] = useState<Profile>();
  useEffect(() => {
    if (first?.profile) setLoadedProfile(first.profile);
  }, [first?.profile]);
  const profile = owner?.profile ?? first?.profile ?? loadedProfile;
  usePublicTitle(guest ? profile?.nickname : undefined);
  const cards =
    feed.data?.pages.flatMap((page) => page.list.map((entry) => ({ entry, works: page.works }))) ??
    [];
  const workGrid = tab === 'work' && !drafts;
  const filtered = Boolean(keyword || tag);
  const clear = () => {
    setInput('');
    setKeyword('');
    setTag('');
  };
  const choose = (next: typeof tab) => {
    setTab(next);
    setDrafts(false);
  };
  const selectTag = (value: string) => {
    setTab('all');
    setTag(value);
  };
  const toggle = () => {
    setDrafts(!drafts);
    setTab('all');
    clear();
    setSearch(false);
  };
  return (
    <>
      <header className="cr-toolbar">
        <Brand />
        <div className="cr-row cr-tools">
          <button
            className="cr-icon"
            aria-label={search ? '关闭搜索' : '搜索内容'}
            aria-pressed={search}
            onClick={() => {
              setSearch(!search);
              setInput('');
              setKeyword('');
            }}
          >
            <Icon name={search ? 'close' : 'search'} size={19} />
          </button>
          {owner ? (
            <a
              className="cr-subtle"
              aria-label="访客预览"
              href={CreationUtil.home(owner.profile.slug)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="eye" size={19} />
              <span className="cr-desktop">访客预览</span>
            </a>
          ) : (
            slug && <Share path={CreationUtil.home(slug)} label="分享主页" />
          )}
          {owner?.write && (
            <button className="cr-primary" onClick={() => owner.write?.()}>
              <Icon name="edit" />
              写点什么
            </button>
          )}
        </div>
      </header>
      <div className="cr-content">
        {search && (
          <div className="cr-search cr-row">
            <Icon name="search" />
            <input
              type="search"
              autoFocus
              aria-label="搜索标题、正文或标签"
              placeholder="搜索标题、正文或标签"
              maxLength={80}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </div>
        )}
        {!drafts && profile && (
          <section className="cr-profile">
            <Scene className="cr-mountain" />
            <div className="cr-id">
              <Avatar />
              <div>
                <div className="cr-row cr-name">
                  <h1>{profile.nickname}</h1>
                  {owner?.profileEdit && (
                    <button className="cr-icon" aria-label="编辑主页" onClick={owner.profileEdit}>
                      <Icon name="edit" size={15} />
                    </button>
                  )}
                </div>
                {profile.bio ? (
                  <p>{profile.bio}</p>
                ) : (
                  owner?.profileEdit && (
                    <button className="cr-bio" onClick={owner.profileEdit}>
                      添加一句个人简介
                    </button>
                  )
                )}
              </div>
            </div>
          </section>
        )}
        {drafts ? (
          <div className="cr-row cr-draft-heading">
            <button className="cr-subtle" onClick={toggle}>
              <Icon name="left" />
              返回主页
            </button>
            <h1>草稿箱</h1>
            {first && <span className="cr-hint">{first.total} 篇</span>}
          </div>
        ) : (
          (profile || owner) && (
            <nav className="cr-tabs" aria-label="内容分类">
              {tabs.map((v) => (
                <button key={v} aria-pressed={v === tab} onClick={() => choose(v)}>
                  {v === 'all' ? '全部' : kinds[v]}
                </button>
              ))}
              {owner && (
                <button className="cr-drafts" onClick={toggle}>
                  <Icon name="draft" />
                  草稿箱{first?.draftCount ? ' ' + first.draftCount : ''}
                </button>
              )}
            </nav>
          )
        )}
        {tag && (
          <button className="cr-filter" aria-label={'取消标签 ' + tag} onClick={() => setTag('')}>
            # {tag} <Icon name="close" size={14} />
          </button>
        )}
        {feed.isPending && (
          <div className="cr-pending" role="status">
            正在加载…
          </div>
        )}
        {feed.isError && (
          <Failure guest={guest} error={feed.error} retry={() => void feed.refetch()} />
        )}
        {feed.isSuccess && !cards.length && (
          <div className="cr-empty">
            <Icon name={drafts ? 'draft' : tab === 'all' ? 'note' : tab} size={30} />
            <h2>
              {filtered
                ? '没有找到相关内容'
                : drafts
                  ? '草稿箱是空的'
                  : guest
                    ? '暂时没有公开内容'
                    : tab === 'all'
                      ? '从第一条记录开始'
                      : '还没有' + kinds[tab]}
            </h2>
            {filtered ? (
              <button className="cr-secondary" onClick={clear}>
                清除筛选
              </button>
            ) : (
              !guest &&
              !drafts &&
              owner.write && (
                <button className="cr-secondary" onClick={() => owner.write?.()}>
                  <Icon name="plus" />
                  开始创作
                </button>
              )
            )}
          </div>
        )}
        <div className={workGrid ? 'cr-works' : 'cr-stream'}>
          {cards.map(({ entry, works }) => (
            <Card
              key={entry.id}
              entry={entry}
              works={works}
              owner={owner}
              draft={drafts}
              grid={workGrid}
              onTag={selectTag}
            />
          ))}
        </div>
        {feed.hasNextPage && (
          <button
            className="cr-secondary cr-more"
            disabled={feed.isFetchingNextPage}
            onClick={() => void feed.fetchNextPage()}
          >
            {feed.isFetchingNextPage ? '加载中…' : '加载更多'}
          </button>
        )}
      </div>
    </>
  );
}

function Card({
  entry,
  works,
  draft,
  owner,
  grid,
  onTag,
}: {
  entry: Entry;
  works: Works;
  draft: boolean;
  owner?: AuthorActions;
  grid: boolean;
  onTag: (tag: string) => void;
}) {
  const doc = entry.document;
  const open = () => (draft && owner?.write ? owner.write(entry) : owner?.read(entry, works));
  const link = (content: ReactNode, className: string) =>
    owner ? (
      <button className={className} onClick={open}>
        {content}
      </button>
    ) : (
      <Link className={className} to={CreationUtil.link(entry.id)}>
        {content}
      </Link>
    );
  const photos = doc.blocks.filter(CreationUtil.isMedia).filter((b) => b.type === 'image');
  const tools = (
    <div className="cr-row cr-card-tools">
      {!draft && (!owner || entry.isPublic) && <Share path={CreationUtil.link(entry.id)} />}
      {owner?.actions && (
        <button
          className="cr-icon"
          aria-label="更多操作"
          onClick={() => owner.actions?.(entry, draft)}
        >
          <Icon name="more" size={19} />
        </button>
      )}
    </div>
  );
  if (grid)
    return (
      <article className="cr-work-card">
        {link(
          <>
            <WorkCover doc={doc} guest={!owner} />
            <strong>
              {doc.title}
              <Icon name="arrow" />
            </strong>
          </>,
          'cr-work-link',
        )}
        <div className="cr-row cr-between">
          <small>
            {!entry.isPublic && owner && <Icon name="lock" size={13} />}{' '}
            <time>{CreationUtil.date(entry.publishedAt)}</time>
            {owner && entry.hasDraft && <span className="cr-draft-flag">有草稿</span>}
          </small>
          {tools}
        </div>
      </article>
    );
  return (
    <article className="cr-card">
      <div className="cr-row cr-between cr-card-header">
        {link(<Meta entry={entry} draft={draft} guest={!owner} />, 'cr-open-meta')}
        {tools}
      </div>
      {doc.kind === 'note' ? (
        <>
          {link(
            <span className="cr-note-text">
              {CreationUtil.text(doc) || (photos.length ? '查看照片' : '未命名随记')}
            </span>,
            'cr-note-link',
          )}
          <Grid images={photos} guest={!owner} />
        </>
      ) : doc.kind === 'work' && !draft ? (
        link(
          <>
            <WorkCover doc={doc} guest={!owner} />
            <strong>
              {doc.title}
              <Icon name="arrow" />
            </strong>
          </>,
          'cr-work-link',
        )
      ) : (
        link(
          <>
            <span className="cr-summary">
              <strong>{doc.title || '未命名' + kinds[doc.kind]}</strong>
              <span>{CreationUtil.summary(doc) || (draft ? '继续编辑' : '阅读全文')}</span>
            </span>
            {photos[0] && <Picture block={photos[0]} guest={!owner} />}
          </>,
          'cr-article-link',
        )
      )}
      <Tags tags={doc.tags} onTag={onTag} />
    </article>
  );
}
