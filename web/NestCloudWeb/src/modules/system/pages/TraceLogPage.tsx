import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { TraceLogApi, type TraceDateRange, type TraceErrorFiltersValue } from '../api/traceLogApi';
import { TraceErrorFilters } from '../components/TraceErrorFilters';
import { TraceErrorList } from '../components/TraceErrorList';
import { TraceLogResults } from '../components/TraceLogResults';
import styles from '../components/TraceLogResults.module.css';

export function TraceLogPage() {
  const [filters, setFilters] = useState<TraceErrorFiltersValue>({});
  const query = useMutation({
    mutationFn: ({ traceId, range }: { traceId: string; range?: TraceDateRange }) =>
      TraceLogApi.query(traceId, range),
    gcTime: 0,
  });
  const showingTrace = !query.isIdle;
  const errors = useQuery({
    queryKey: ['trace-logs', 'errors', filters],
    queryFn: ({ signal }) => TraceLogApi.errors(filters, signal),
    enabled: !showingTrace,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });

  function applyFilters(next: TraceErrorFiltersValue) {
    if (
      next.service === filters.service &&
      next.kind === filters.kind &&
      next.status === filters.status &&
      next.startDate === filters.startDate &&
      next.endDate === filters.endDate
    ) {
      void errors.refetch();
    } else {
      setFilters(next);
    }
  }

  function openTrace(id: string, dates: TraceDateRange = filters) {
    if (query.isPending) return;
    const { startDate, endDate } = dates;
    query.mutate({ traceId: id, range: startDate && endDate ? { startDate, endDate } : undefined });
  }

  return (
    <section className={styles.page} aria-label="日志查询">
      {showingTrace ? (
        <div className={styles.traceToolbar} role="group" aria-label="当前链路">
          <button
            className="btn btn-sm btn-outline-secondary"
            type="button"
            onClick={() => query.reset()}
          >
            返回错误链路
          </button>
          <code className={styles.traceIdentifier}>{query.variables?.traceId}</code>
          {query.isSuccess && !!query.data.list.length ? (
            <span className={styles.logCount} role="status">
              {query.data.list.length} 条日志
            </span>
          ) : null}
        </div>
      ) : (
        <>
          <TraceErrorFilters filters={filters} onApply={applyFilters} onOpenTrace={openTrace} />
          <TraceErrorList
            items={errors.data?.list}
            loading={errors.isPending}
            refreshing={errors.isFetching && !errors.isPending}
            error={errors.error?.message}
            truncated={errors.data?.truncated}
            filtered={
              filters.service !== undefined ||
              filters.kind !== undefined ||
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
              {query.variables.range ? '所选日期内未找到匹配日志' : '最近 24 小时内未找到匹配日志'}
            </p>
          ) : null}
          {query.data.truncated ? (
            <div className="alert alert-warning mb-0" role="status">
              普通日志按上限显示，调用树结构记录另行加载。
            </div>
          ) : null}
          {query.data.incompleteStructure ? (
            <div className="alert alert-warning mb-0" role="status">
              部分调用树记录未能加载，请重新查询。
            </div>
          ) : null}
          {query.data.list.length ? (
            <TraceLogResults
              key={query.variables.traceId}
              traceId={query.variables.traceId}
              range={query.variables.range}
              entries={query.data.list}
              truncated={query.data.truncated}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
