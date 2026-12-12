import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { CreationApi } from '../api/CreationApi';
import { Dialog, Failure, Icon } from '../components/Common';
import { formats, type Entry } from '../types';

export function WorkPicker({
  accountId,
  select,
  close,
}: {
  accountId: number;
  select: (entry: Entry) => void;
  close: () => void;
}) {
  const [search, setSearch] = useState('');
  const [keyword, setKeyword] = useState('');
  const feed = useInfiniteQuery({
    queryKey: ['creation', 'picker', accountId, keyword],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => CreationApi.feed(pageParam, { kind: 'work', keyword }),
    getNextPageParam: (last) =>
      last.pageNum * last.pageSize < last.total ? last.pageNum + 1 : undefined,
    retry: false,
    gcTime: 0,
  });
  const entries = feed.data?.pages.flatMap((page) => page.list) ?? [];
  return (
    <Dialog title="插入已有作品" close={close}>
      <form
        className="cr-row"
        onSubmit={(e) => {
          e.preventDefault();
          setKeyword(search.trim());
        }}
      >
        <input
          type="search"
          maxLength={80}
          className="cr-field"
          placeholder="搜索作品"
          aria-label="搜索作品"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (!e.target.value) setKeyword('');
          }}
        />
        <button className="cr-secondary">搜索</button>
      </form>
      <p className="cr-hint">作品会直接显示在段落之间。公开文章只能引用公开作品。</p>
      {feed.isPending && <p role="status">正在读取作品…</p>}
      {feed.isError && <Failure error={feed.error} retry={() => void feed.refetch()} />}
      {feed.isSuccess && !entries.length && (
        <p>{keyword ? '未找到匹配的作品。' : '先在「作品」中保存一件作品，再回到文章插入。'}</p>
      )}
      <div className="cr-options">
        {entries.map((entry) => {
          const format = entry.document.format!;
          return (
            <button key={entry.id} onClick={() => select(entry)}>
              <Icon name={format === 'gallery' ? 'image' : format} />
              <span>
                {entry.document.title}
                <small>
                  {formats[format]} · {entry.isPublic ? '公开' : '仅自己'}
                </small>
              </span>
              <Icon name="plus" />
            </button>
          );
        })}
      </div>
      {feed.hasNextPage && (
        <button
          className="cr-secondary"
          disabled={feed.isFetchingNextPage}
          onClick={() => void feed.fetchNextPage()}
        >
          加载更多作品
        </button>
      )}
    </Dialog>
  );
}
