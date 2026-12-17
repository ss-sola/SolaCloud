import { FileTraceSource, FileSourceContext, useTraceSource } from '../api/fileTraceSource';
import { TraceRanking } from '../components/TraceRanking';
import { TraceWaterfall } from '../components/TraceWaterfall';
import performanceStyles from '../components/TracePerformance.module.css';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { TraceLogApi, type TraceErrorFiltersValue, type TraceLogScope } from '../api/traceLogApi';
import { TraceErrorFilters } from '../components/TraceErrorFilters';
import { TraceErrorList } from '../components/TraceErrorList';
import { TraceLogResults } from '../components/TraceLogResults';
import styles from '../components/TraceLogResults.module.css';
import { downloadTraceLog } from '../utils/traceLogExport';

export function TraceLogPage() {
  const [source, setSource] = useState<FileTraceSource | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  async function load(files: File[]) {
    if (!files.length) return;
    setLoading(true);
    setError('');
    try {
      setSource(await FileTraceSource.load(files));
    } catch (e) {
      setError(e instanceof Error ? e.message : '文件读取失败');
    } finally {
      setLoading(false);
    }
  }
  return (
    <FileSourceContext.Provider value={source}>
      <TraceWorkspace
        key={source?.id ?? 'online'}
        controls={
          <>
            <input
              hidden
              ref={picker}
              type="file"
              multiple
              accept=".jsonl,.log,.ndjson,.json,.txt"
              aria-label="选择日志文件"
              onChange={(e) => {
                void load(Array.from(e.currentTarget.files ?? []));
                e.currentTarget.value = '';
              }}
            />
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              disabled={loading}
              onClick={() => picker.current?.click()}
            >
              {loading ? '正在导入…' : '导入日志文件'}
            </button>
            {source && (
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                disabled={loading}
                onClick={() => {
                  setSource(null);
                  setError('');
                }}
              >
                返回在线日志
              </button>
            )}
          </>
        }
        error={error}
      />
    </FileSourceContext.Provider>
  );
}

function TraceWorkspace({ controls, error }: { controls: React.ReactNode; error: string }) {
  const { api, sourceId, file } = useTraceSource();
  const [tracePage, setTracePage] = useState(0);
  const [showFiles, setShowFiles] = useState(Boolean(file));
  const fileTraces = useMemo(() => {
    if (!file) return [];
    return Array.from(file.traces, ([id, lines]) => {
      const root = (lines.find((line) => !line.event.parentSpanId) ?? lines[0]).event;
      return { id, root, count: lines.length };
    }).sort((a, b) => b.root.startedAtMs - a.root.startedAtMs);
  }, [file]);
  const [ranking, setRanking] = useState(false);
  const [minimum, setMinimum] = useState('');
  const durationFilter = { value: minimum, onChange: setMinimum };
  const [waterfall, setWaterfall] = useState(false);
  const [filters, setFilters] = useState<TraceErrorFiltersValue>({});
  const query = useMutation({
    mutationFn: ({ traceId, range }: { traceId: string; range?: TraceLogScope }) =>
      api.query(traceId, range),
    gcTime: 0,
  });
  const showingTrace = !query.isIdle;
  const sources = useQuery({
    queryKey: ['trace-logs', 'sources'],
    enabled: !file,
    queryFn: ({ signal }) => TraceLogApi.sources(signal),
    staleTime: 60_000,
    retry: false,
  });
  const errors = useQuery({
    queryKey: ['trace-logs', 'errors', sourceId, 'http', filters],
    queryFn: ({ signal }) => api.errors({ ...filters, kind: 'http' }, signal),
    enabled: !showingTrace && !ranking && !showFiles,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });

  function applyFilters(next: TraceErrorFiltersValue) {
    if (
      next.job === filters.job &&
      next.service === filters.service &&
      next.status === filters.status &&
      next.startDate === filters.startDate &&
      next.endDate === filters.endDate
    ) {
      void errors.refetch();
    } else {
      setFilters(next);
    }
  }

  function openTrace(id: string, scope: TraceLogScope = filters) {
    if (query.isPending) return;
    const { job, startDate, endDate } = scope;
    const range: TraceLogScope = startDate && endDate ? { startDate, endDate } : {};
    if (job) range.job = job;
    setMinimum('');
    setWaterfall(ranking);
    if (!ranking && job !== filters.job) setFilters({ ...filters, job });
    query.mutate({ traceId: id, range: job || range.startDate ? range : undefined });
  }

  return (
    <section className={styles.page} aria-label="日志查询">
      {!showingTrace && (
        <nav className={performanceStyles.tabs} aria-label="日志视图">
          <button
            aria-pressed={!ranking && !showFiles}
            onClick={() => {
              setShowFiles(false);
              setRanking(false);
            }}
          >
            错误链路
          </button>
          <button
            aria-pressed={ranking}
            onClick={() => {
              setShowFiles(false);
              setRanking(true);
            }}
          >
            慢接口排行
          </button>
          {file && (
            <button
              aria-pressed={showFiles}
              onClick={() => {
                setRanking(false);
                setShowFiles(true);
              }}
            >
              文件链路
            </button>
          )}
          <div className={performanceStyles.importActions}>{controls}</div>
        </nav>
      )}
      {!showingTrace && error && (
        <div role="alert" className="alert alert-danger mb-0">
          {error}
        </div>
      )}
      {!showingTrace && file && (
        <div className={styles.traceToolbar}>
          <strong className={styles.traceIdentifier}>{file.name}</strong>
          <span>
            {file.records.length} 条事件 · {file.traces.size} 条链路
            {file.skipped ? ' · 已跳过 ' + file.skipped + ' 条无效记录' : ''}
          </span>
          <span className={styles.logCount}>仅在本页读取</span>
        </div>
      )}
      {showFiles && file && !showingTrace && (
        <section className={performanceStyles.panel}>
          <div className={performanceStyles.scroll}>
            <table className={performanceStyles.rank}>
              <thead>
                <tr>
                  <th>链路入口</th>
                  <th>traceId</th>
                  <th>开始时间</th>
                  <th>事件数</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {fileTraces
                  .slice(tracePage * 20, tracePage * 20 + 20)
                  .map(({ id, root, count }) => {
                    return (
                      <tr key={id} onClick={() => openTrace(id, {})}>
                        <td>
                          {root.method} {root.name.split(/[?#]/)[0]}
                          <br />
                          <small>{root.service}</small>
                        </td>
                        <td>
                          <code>{id}</code>
                        </td>
                        <td>{new Date(root.startedAtMs).toLocaleString('zh-CN')}</td>
                        <td>{count}</td>
                        <td>
                          <button className={performanceStyles.link}>查看链路</button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          <footer className={performanceStyles.head}>
            <button disabled={!tracePage} onClick={() => setTracePage(tracePage - 1)}>
              上一页
            </button>
            {tracePage + 1} / {Math.ceil(fileTraces.length / 20)}
            <button
              disabled={(tracePage + 1) * 20 >= fileTraces.length}
              onClick={() => setTracePage(tracePage + 1)}
            >
              下一页
            </button>
          </footer>
        </section>
      )}
      {ranking && (
        <div className={performanceStyles.rankPage} hidden={showingTrace}>
          <TraceRanking jobs={file ? [file.name] : sources.data?.jobs} onOpen={openTrace} />
        </div>
      )}
      {showingTrace ? (
        <div className={styles.traceToolbar} role="group" aria-label="当前链路">
          <button
            className="btn btn-sm btn-outline-secondary"
            type="button"
            onClick={() => query.reset()}
          >
            {showFiles ? '返回文件链路' : ranking ? '返回慢接口排行' : '返回错误链路'}
          </button>
          <code className={styles.traceIdentifier}>{query.variables?.traceId}</code>
          {query.variables?.range?.job ? (
            <span className={styles.logCount}>{query.variables.range.job}</span>
          ) : null}
          {query.isSuccess && !!query.data.list.length ? (
            <>
              <span className={styles.logCount} role="status">
                {query.data.list.length} 条日志
              </span>
              <button
                className="btn btn-sm btn-outline-secondary"
                type="button"
                onClick={() =>
                  downloadTraceLog({
                    ...query.data,
                    ...query.variables,
                    job: file?.name ?? query.variables.range?.job ?? sources.data?.jobs[0],
                  })
                }
              >
                导出链路
              </button>
            </>
          ) : null}
        </div>
      ) : ranking || showFiles ? null : (
        <>
          <TraceErrorFilters
            filters={filters}
            jobs={file ? [file.name] : sources.data?.jobs}
            onApply={applyFilters}
            onOpenTrace={openTrace}
          />
          <TraceErrorList
            items={errors.data?.list}
            loading={errors.isPending}
            refreshing={errors.isFetching && !errors.isPending}
            error={errors.error?.message}
            truncated={errors.data?.truncated}
            filtered={
              !!file ||
              filters.job !== undefined ||
              filters.service !== undefined ||
              filters.status !== undefined ||
              filters.startDate !== undefined
            }
            onRefresh={() => void errors.refetch()}
            onSelect={openTrace}
          />
        </>
      )}

      {query.isPending ? (
        <p className="text-secondary mb-0" role="status">
          正在加载调用链…
        </p>
      ) : null}

      {query.isError ? (
        <div className="alert alert-danger mb-0" role="alert">
          {query.error.message}
        </div>
      ) : null}

      {query.isSuccess ? (
        <>
          {query.data.list.length === 0 ? (
            <p className="text-secondary mb-0" role="status">
              {file
                ? '文件中未找到匹配日志'
                : query.variables.range?.startDate
                  ? '所选日期内未找到匹配日志'
                  : '最近 24 小时内未找到匹配日志'}
            </p>
          ) : null}
          {query.data.incompleteStructure ? (
            <div className="alert alert-warning mb-0" role="status">
              部分调用树记录未能加载，请重新查询。
            </div>
          ) : null}
          {query.data.list.length ? (
            <>
              <nav className={performanceStyles.tabs} aria-label="链路视图">
                <button aria-pressed={!waterfall} onClick={() => setWaterfall(false)}>
                  调用图
                </button>
                <button aria-pressed={waterfall} onClick={() => setWaterfall(true)}>
                  瀑布图
                </button>
              </nav>
              {waterfall ? (
                <TraceWaterfall
                  durationFilter={durationFilter}
                  entries={query.data.list}
                  traceId={query.variables.traceId}
                  range={query.variables.range}
                />
              ) : (
                <TraceLogResults
                  key={query.variables.traceId}
                  traceId={query.variables.traceId}
                  range={query.variables.range}
                  durationFilter={durationFilter}
                  entries={query.data.list}
                  truncated={query.data.incompleteStructure}
                />
              )}
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
