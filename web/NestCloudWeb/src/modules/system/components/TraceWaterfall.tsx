import { TraceDurationFilter, type DurationFilter } from './TraceDurationFilter';
import { useTraceSource } from '../api/fileTraceSource';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { type TraceLogEntry, type TraceLogScope } from '../api/traceLogApi';
import {
  buildTraceCallTree,
  buildTraceCallView,
  formatTraceRequest,
  parseLog,
  traceCallStatus,
  type TraceCallNode,
} from '../utils/traceLogPresentation';
import styles from './TracePerformance.module.css';

function timeline(roots: TraceCallNode[]) {
  const stack = [...roots].reverse().map((node) => ({ node, depth: 0 }));
  const rows: {
    node: TraceCallNode;
    depth: number;
    name: string;
    at: number;
    duration: number | undefined;
    kind: string;
  }[] = [];
  let start = Infinity,
    end = -Infinity;
  while (stack.length) {
    const { node, depth } = stack.pop()!;
    const { fields, methodName, queueEvent } = node.row.parsed;
    const elapsed = fields?.durationMs;
    const duration =
      typeof elapsed === 'number' && Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : undefined;
    const at =
      fields?.startedAtMs ??
      Number(BigInt(node.row.entry.timestampNs) / 1000000n) - (duration ?? 0);
    const name =
      methodName ??
      queueEvent?.name ??
      formatTraceRequest(fields) ??
      fields?.name ??
      node.row.entry.service;
    start = Math.min(start, at);
    end = Math.max(end, at + (duration ?? 0));
    rows.push({ node, depth, name, at, duration, kind: fields?.kind ?? 'http' });
    for (let i = node.children.length - 1; i >= 0; i--)
      stack.push({ node: node.children[i], depth: depth + 1 });
  }
  const longest = rows
    .filter((row) => row.depth > 0 && !row.node.children.length && row.duration)
    .sort((a, b) => b.duration! - a.duration!)[0];
  return { rows, start, total: Math.max(0, end - start), longest };
}
const ms = (n: number) => Number(n.toFixed(3)).toLocaleString('zh-CN') + ' ms';
type Props = { traceId: string; range?: TraceLogScope; entries: TraceLogEntry[] };
function Inspector({ node, traceId, range }: { node: TraceCallNode } & Omit<Props, 'entries'>) {
  const [tab, setTab] = useState(0);
  const { api, sourceId } = useTraceSource();
  const detail = useQuery({
    queryKey: ['trace-log-detail', sourceId, traceId, node.row.entry.entryId, range],
    queryFn: ({ signal }) => api.detail(traceId, node.row.entry.entryId, { range, signal }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (detail.isPending) return <p role="status">正在加载详情…</p>;
  if (detail.isError)
    return (
      <p role="alert">
        {detail.error.message} <button onClick={() => void detail.refetch()}>重试</button>
      </p>
    );
  const { fields } = parseLog(detail.data.message);
  const http = fields?.httpDetails;
  const parts = http
    ? [
        {
          请求头: http.requestHeaders,
          路径参数: http.params,
          查询参数: http.query,
          请求体: http.requestBody,
        },
        { 响应头: http.responseHeaders, 响应体: http.responseBody },
      ]
    : [fields?.methodDetails?.input, fields?.methodDetails?.output];
  const section = parts[tab];
  const value =
    section && 'value' in section && section.state === 'captured' ? section.value : section;
  return (
    <>
      <nav className={styles.tabs}>
        {['入参', '出参', '日志原文'].map((label, i) => (
          <button key={label} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {label}
          </button>
        ))}
      </nav>
      <pre>
        {tab === 2
          ? fields
            ? JSON.stringify(fields, null, 2)
            : detail.data.message
          : (JSON.stringify(value, null, 2) ?? '未采集')}
      </pre>
    </>
  );
}

export function TraceWaterfall({
  entries,
  traceId,
  range,
  durationFilter,
}: Props & { durationFilter?: DurationFilter }) {
  const roots = useMemo(() => buildTraceCallTree(entries), [entries]);
  const original = useMemo(() => timeline(roots), [roots]);
  const { start, total } = original;
  const minimumMs = Number(durationFilter?.value || 0);
  const { rows, longest } = useMemo(
    () =>
      minimumMs > 0 ? timeline(buildTraceCallView(roots, new Set(), minimumMs).roots) : original,
    [roots, minimumMs, original],
  );
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [selected, setSelected] = useState(longest?.node.id ?? rows[0]?.node.id);
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') setFull(false);
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [full]);
  const active = rows.find((row) => row.node.id === selected) ?? longest ?? rows[0];
  const root = original.rows[0]?.node.row.parsed.fields;
  const outcome = active && traceCallStatus(active.node.row.parsed, active.node.row.entry.level);
  let hiddenDepth = Infinity;
  const visible = rows.filter((row) => {
    if (row.depth > hiddenDepth) return false;
    hiddenDepth = collapsed.has(row.node.id) ? row.depth : Infinity;
    return true;
  });
  const scale = total || 1;
  return (
    <div className={styles.waterfall} data-full={full}>
      <section className={styles.panel}>
        <header className={styles.head}>
          <strong>{original.rows[0]?.name}</strong>
          {root?.status && (
            <span className={styles.badge} data-error={root.status >= 400}>
              HTTP {root.status}
            </span>
          )}
          <span>{new Date(start).toLocaleString('zh-CN')}</span>
          <b>总耗时 {ms(total)}</b>
          {durationFilter && <TraceDurationFilter {...durationFilter} />}
          <button
            onClick={() =>
              setCollapsed(
                collapsed.size
                  ? new Set()
                  : new Set(rows.filter((r) => r.node.children.length).map((r) => r.node.id)),
              )
            }
          >
            {collapsed.size ? '展开全部' : '收起全部'}
          </button>
          <button onClick={() => setFull(!full)}>{full ? '退出全屏' : '全屏'}</button>
        </header>
        {!rows.length && (
          <p role="status" className="text-center my-2">
            没有符合筛选条件的调用
          </p>
        )}
        <div className={styles.scroll}>
          <div className={styles.chart}>
            <div className={styles.axis}>
              <span>调用名称</span>
              <span>耗时</span>
              <div>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span key={i}>{ms((total * i) / 5)}</span>
                ))}
              </div>
            </div>
            {visible.map((row) => {
              const { node, depth, name, at, duration, kind } = row;
              const open = !collapsed.has(node.id);
              const failed = traceCallStatus(node.row.parsed, node.row.entry.level) === 'failed';
              return (
                <div
                  key={node.id}
                  className={styles.line}
                  data-selected={active === row}
                  data-kind={kind}
                  data-longest={row === longest}
                  data-failed={failed}
                >
                  <div style={{ paddingLeft: Math.min(depth, 10) * 14 }}>
                    {node.children.length > 0 ? (
                      <button
                        aria-label={(open ? '收起 ' : '展开 ') + name}
                        aria-expanded={open}
                        onClick={() => {
                          const next = new Set(collapsed);
                          if (open) next.add(node.id);
                          else next.delete(node.id);
                          setCollapsed(next);
                        }}
                      >
                        {open ? '⌄' : '›'}
                      </button>
                    ) : (
                      <span className={styles.indent} />
                    )}
                    <button
                      className={styles.name}
                      title={name}
                      onClick={() => setSelected(node.id)}
                    >
                      {name}
                    </button>
                    <small>{kind.toUpperCase()}</small>
                    {row === longest && <em>最慢叶节点</em>}
                  </div>
                  <span>{duration === undefined ? '—' : ms(duration)}</span>
                  <button
                    aria-label={'查看 ' + name + ' 耗时'}
                    className={styles.track}
                    onClick={() => setSelected(node.id)}
                    title={name + ' · 开始偏移 ' + ms(at - start)}
                  >
                    <i
                      style={{
                        left: ((at - start) / scale) * 100 + '%',
                        width: ((duration ?? 0) / scale) * 100 + '%',
                      }}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      {active && (
        <section className={styles.inspector}>
          <header className={styles.head}>
            <strong>{active.name}</strong>
            <span className={styles.badge} data-error={outcome === 'failed'}>
              {active.node.row.parsed.fields?.outcome === 'aborted'
                ? '已中止'
                : outcome === 'failed'
                  ? '失败'
                  : outcome === 'succeeded'
                    ? '成功'
                    : '未知'}
            </span>
            <span>{active.node.row.entry.service}</span>
          </header>
          <div className={styles.stats}>
            <div>
              开始偏移<b>{ms(active.at - start)}</b>
            </div>
            <div>
              执行耗时<b>{active.duration === undefined ? '—' : ms(active.duration)}</b>
            </div>
            <div>
              占总耗时
              <b>
                {total && active.duration !== undefined
                  ? ((100 * active.duration) / total).toFixed(1) + '%'
                  : '—'}
              </b>
            </div>
          </div>
          <Inspector key={active.node.id} node={active.node} traceId={traceId} range={range} />
        </section>
      )}
    </div>
  );
}
