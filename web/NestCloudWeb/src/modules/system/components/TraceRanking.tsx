import { useTraceSource } from '../api/fileTraceSource';
import { Fragment, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type RankedRoute, type RankingFilters, type TraceLogScope } from '../api/traceLogApi';
import { TraceDateRangePicker } from './TraceDateRangePicker';
import { dateRangeError, localToday } from './TraceErrorFilters';
import styles from './TracePerformance.module.css';

const defaults: RankingFilters = { thresholdMs: 1000 };
const pageSize = 10;
const duration = (ms: number) => ms.toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' ms';
type OpenTrace = (id: string, range: TraceLogScope) => void;
function SlowRequests({
  filters,
  row,
  onOpen,
}: {
  filters: RankingFilters;
  row: RankedRoute;
  onOpen: OpenTrace;
}) {
  const { api, sourceId } = useTraceSource();
  const samples = useQuery({
    queryKey: ['trace-logs', sourceId, 'slow', filters, row.service, row.method, row.route],
    queryFn: ({ signal }) => api.slow(filters, row, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (samples.isError) return <p role="alert">{samples.error.message}</p>;
  if (samples.isPending) return <span role="status">正在加载慢请求…</span>;
  if (!samples.data.list.length) return <span>该时间范围内没有达到阈值的请求</span>;
  return (
    <div className={styles.samples}>
      <strong>最近慢请求</strong>
      <table>
        <thead>
          <tr>
            <th>请求时间</th>
            <th>traceId</th>
            <th>状态</th>
            <th>耗时</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          {samples.data.list.map((item) => {
            const time = new Date(Number(BigInt(item.timestampNs) / 1000000n));
            return (
              <tr key={item.timestampNs + item.traceId}>
                <td>
                  {time.toLocaleString('zh-CN', { hour12: false })}.
                  {String(time.getMilliseconds()).padStart(3, '0')}
                </td>
                <td>
                  <code title={item.traceId}>
                    {item.traceId.slice(0, 8)}…{item.traceId.slice(-7)}
                  </code>
                </td>
                <td>
                  <span className={styles.badge} data-error={Number(item.status) >= 400}>
                    {item.status ?? '—'}
                  </span>
                </td>
                <td>{duration(item.durationMs)}</td>
                <td>
                  <button className={styles.link} onClick={() => onOpen(item.traceId, filters)}>
                    查看瀑布图 →
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function TraceRanking({ jobs, onOpen }: { jobs?: string[]; onOpen: OpenTrace }) {
  const [draft, setDraft] = useState(defaults);
  const [filters, setFilters] = useState(defaults);
  const [expanded, setExpanded] = useState('');
  const [page, setPage] = useState(0);
  const [error, setError] = useState('');
  const { api, sourceId } = useTraceSource();
  const ranking = useQuery({
    queryKey: ['trace-logs', sourceId, 'ranking', filters],
    queryFn: ({ signal }) => api.ranking(filters, signal),
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const rows = ranking.data?.list ?? [];
  const last = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const current = Math.min(page, last);
  function apply(next: RankingFilters) {
    const problem = dateRangeError(next.startDate ?? '', next.endDate ?? '', localToday());
    setError(problem);
    if (problem) return;
    setExpanded('');
    setPage(0);
    if (
      next.job === filters.job &&
      next.service === filters.service &&
      next.thresholdMs === filters.thresholdMs &&
      next.startDate === filters.startDate &&
      next.endDate === filters.endDate
    )
      void ranking.refetch();
    else setFilters(next);
  }
  return (
    <>
      <form
        className={styles.filters}
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <label>
          日志来源
          <select
            className="form-select form-select-sm"
            value={draft.job ?? ''}
            onChange={(e) => setDraft({ ...draft, job: e.target.value || undefined })}
          >
            <option value="">{jobs?.[0] ?? '默认来源'}</option>
            {jobs?.slice(1).map((job) => (
              <option key={job}>{job}</option>
            ))}
          </select>
        </label>
        <label>
          服务
          <input
            className="form-control form-control-sm"
            placeholder="全部服务"
            list="trace-services"
            value={draft.service ?? ''}
            onChange={(e) => setDraft({ ...draft, service: e.target.value || undefined })}
          />
        </label>
        <datalist id="trace-services">
          {[...new Set(rows.map((row) => row.service))].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </datalist>
        <div>
          <TraceDateRangePicker
            value={draft}
            today={localToday()}
            onChange={(range) =>
              setDraft({ ...draft, startDate: range.startDate, endDate: range.endDate })
            }
          />
        </div>
        <label>
          慢请求阈值 (ms)
          <input
            className="form-control form-control-sm"
            type="number"
            min={1}
            max={86400000}
            required
            value={draft.thresholdMs || ''}
            onChange={(e) => setDraft({ ...draft, thresholdMs: Number(e.target.value) })}
          />
        </label>
        <button className="btn btn-sm btn-success" type="submit">
          查询
        </button>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          onClick={() => {
            setDraft(defaults);
            apply(defaults);
          }}
        >
          重置
        </button>
      </form>
      {error && (
        <span role="alert" className="text-danger">
          {error}
        </span>
      )}
      <section className={styles.panel}>
        <header className={styles.head}>
          <strong>慢接口排行榜</strong>
          <button
            className="btn btn-sm btn-outline-secondary"
            disabled={ranking.isFetching}
            onClick={() => {
              setExpanded('');
              void ranking.refetch();
            }}
          >
            刷新
          </button>
        </header>
        {ranking.isError ? (
          <p role="alert" className="text-danger">
            {ranking.error.message}
          </p>
        ) : ranking.isPending ? (
          <p role="status">正在统计接口耗时…</p>
        ) : !rows.length ? (
          <p>该时间范围内暂无 HTTP 请求</p>
        ) : (
          <>
            <div className={styles.scroll}>
              <table className={styles.rank}>
                <thead>
                  <tr>
                    <th>排名</th>
                    <th>接口</th>
                    <th>请求量</th>
                    <th>平均耗时</th>
                    <th title="95% 的请求耗时在该值以内" aria-sort="descending">
                      P95 耗时 ↓
                    </th>
                    <th>最大耗时</th>
                    <th>慢请求占比</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(current * pageSize, (current + 1) * pageSize).map((row, i) => {
                    const key = [row.service, row.method, row.route].join(' ');
                    const open = expanded === key;
                    const index = current * pageSize + i + 1;
                    return (
                      <Fragment key={key}>
                        <tr data-open={open} onClick={() => setExpanded(open ? '' : key)}>
                          <td>
                            {open ? '⌄' : '›'} <b>{index}</b>
                          </td>
                          <td>
                            <button aria-expanded={open} className={styles.route}>
                              <span className={styles.badge} data-post={row.method !== 'GET'}>
                                {row.method}
                              </span>{' '}
                              {row.route}
                              <small>{row.service}</small>
                            </button>
                          </td>
                          <td>{row.count.toLocaleString()}</td>
                          <td>{duration(row.averageMs)}</td>
                          <td>
                            <div className={styles.metric}>
                              <div>
                                <i
                                  style={{
                                    width: (100 * row.p95Ms) / (rows[0].p95Ms || 1) + '%',
                                    background: index === 1 ? '#e88b21' : undefined,
                                  }}
                                />
                              </div>
                              {duration(row.p95Ms)}
                            </div>
                          </td>
                          <td>{duration(row.maxMs)}</td>
                          <td>{((100 * row.slowCount) / row.count).toFixed(1)}%</td>
                        </tr>
                        {open && (
                          <tr data-open="true">
                            <td colSpan={7} onClick={(event) => event.stopPropagation()}>
                              <SlowRequests filters={filters} row={row} onOpen={onOpen} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className={styles.head}>
              <span>共 {rows.length} 条</span>
              <div>
                <button disabled={!current} onClick={() => setPage(current - 1)}>
                  上一页
                </button>{' '}
                {current + 1} / {last + 1}{' '}
                <button disabled={current === last} onClick={() => setPage(current + 1)}>
                  下一页
                </button>
              </div>
            </footer>
          </>
        )}
      </section>
    </>
  );
}
