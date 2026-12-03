import { useId } from 'react';
import type { TraceErrorItem } from '../api/traceLogApi';
import { formatTraceLogTime } from '../utils/formatters';
import styles from './TraceErrorList.module.css';

interface TraceErrorListProps {
  items?: readonly TraceErrorItem[];
  loading: boolean;
  refreshing: boolean;
  error?: string;
  truncated?: boolean;
  filtered?: boolean;
  onRefresh: () => void;
  onSelect: (traceId: string) => void;
}

const kindLabels: Record<TraceErrorItem['kind'], string> = {
  http: 'HTTP 错误',
  rpc: 'RPC 失败',
  method: '方法失败',
  log: '错误日志',
};

export function TraceErrorList({
  items,
  loading,
  refreshing,
  error,
  truncated,
  filtered,
  onRefresh,
  onSelect,
}: TraceErrorListProps) {
  const title = useId();
  const busy = loading || refreshing;

  return (
    <section className={styles.panel} aria-labelledby={title} aria-busy={busy}>
      <header className={styles.header}>
        <h2 id={title}>最近错误链路</h2>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          disabled={busy}
          onClick={onRefresh}
        >
          {refreshing ? '刷新中…' : error ? '重试' : '刷新'}
        </button>
      </header>

      {loading ? (
        <p className={styles.feedback} role="status">
          正在加载错误链路…
        </p>
      ) : null}
      {error ? (
        <p className={`${styles.feedback} text-danger`} role="alert">
          {error}
        </p>
      ) : null}
      {items?.length ? (
        <>
          <div className={styles.labels} aria-hidden="true">
            <span>错误</span>
            <span>服务</span>
            <span>最近出错时间</span>
            <span>traceId</span>
          </div>
          <ul className={styles.list}>
            {items.map((item) => (
              <TraceErrorRow key={item.traceId} item={item} onSelect={onSelect} />
            ))}
          </ul>
          {truncated ? (
            <p className={styles.more} role="status">
              仅显示最近的部分错误链路
            </p>
          ) : null}
        </>
      ) : !loading && !error ? (
        <p className={styles.feedback} role="status">
          {filtered ? '没有符合筛选条件的错误链路' : '最近 24 小时没有找到错误链路'}
        </p>
      ) : null}
    </section>
  );
}

function TraceErrorRow({
  item,
  onSelect,
}: {
  item: TraceErrorItem;
  onSelect: (traceId: string) => void;
}) {
  const detail = useId();
  const time = formatTraceLogTime(item.timestampNs);
  const status = item.status === undefined ? kindLabels[item.kind] : `HTTP ${item.status}`;

  return (
    <li>
      <button
        type="button"
        className={styles.row}
        aria-label={`查看链路 ${item.traceId}`}
        aria-describedby={`${detail} ${detail}-service ${detail}-time`}
        onClick={() => onSelect(item.traceId)}
      >
        <span className={styles.error} id={detail}>
          <span className={styles.badge}>{status}</span>
          {item.operation ? <span className={styles.operation}>{item.operation}</span> : null}
        </span>
        <span className={styles.service} id={`${detail}-service`}>
          {item.service}
        </span>
        <span className={styles.time} id={`${detail}-time`}>
          {time}
        </span>
        <code className={styles.traceId}>{item.traceId}</code>
        <span aria-hidden="true" className={styles.chevron}>
          ›
        </span>
      </button>
    </li>
  );
}
