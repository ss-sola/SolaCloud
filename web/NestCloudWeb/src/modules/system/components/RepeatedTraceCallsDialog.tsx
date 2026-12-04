import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatTraceLogTime } from '../utils/formatters';
import type { TraceDateRange } from '../api/traceLogApi';
import {
  methodOutcomeLabels,
  traceCallStatus,
  type TraceCallNode,
} from '../utils/traceLogPresentation';
import styles from './RepeatedTraceCallsDialog.module.css';
import { TraceLogContent } from './TraceLogDetails';
import dialogStyles from './TraceLogResults.module.css';

interface RepeatedTraceCallsDialogProps {
  traceId: string;
  range?: TraceDateRange;
  titleText: string;
  calls: readonly TraceCallNode[];
  numbers: ReadonlyMap<string, number>;
  initialCallId?: string;
  onClose: () => void;
}

export function RepeatedTraceCallsDialog({
  traceId,
  range,
  titleText,
  calls,
  numbers,
  initialCallId,
  onClose,
}: RepeatedTraceCallsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const identity = useId();
  const title = useId();
  const detail = useId();
  const [selectedId, setSelectedId] = useState(initialCallId);
  const rows = useMemo(() => {
    return [...calls]
      .sort(
        (left, right) => (numbers.get(left.id) ?? Infinity) - (numbers.get(right.id) ?? Infinity),
      )
      .map((call) => {
        const { entry, parsed, timestampNs } = call.row;
        const number = numbers.get(call.id);
        const durationMs = parsed.fields?.durationMs;
        const httpStatus = parsed.fields?.status;
        const queueEvent = parsed.queueEvent;
        return {
          id: call.id,
          entryId: entry.entryId,
          order: number === undefined ? '调用' : `#${number}`,
          status: traceCallStatus(parsed, entry.level),
          httpStatus: typeof httpStatus === 'number' ? `HTTP ${httpStatus}` : undefined,
          duration: typeof durationMs === 'number' ? `${durationMs} ms` : '耗时未知',
          time: formatTraceLogTime(timestampNs),
          queueEvent,
        };
      });
  }, [calls, numbers]);
  const selected = rows.find(({ id }) => id === selectedId);
  const failedCount = rows.filter(({ status }) => status === 'failed').length;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => element.close();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className={dialogStyles.dialog}
      aria-labelledby={`${identity} ${title}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className={dialogStyles.dialogHeader}>
        <div className={dialogStyles.dialogHeading}>
          <div className={dialogStyles.dialogIdentity}>
            <span id={identity}>按次调用详情</span>
          </div>
          <h3 id={title}>{titleText}</h3>
        </div>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={close}>
          关闭
        </button>
      </header>
      <div className={dialogStyles.dialogBody}>
        <div className={styles.summary}>
          <div className={styles.totals}>
            <strong>{rows.length} 次调用</strong>
            {failedCount > 0 && (
              <span className={dialogStyles.dialogStatus} data-state="failed">
                {failedCount} 次失败
              </span>
            )}
          </div>
        </div>
        <div className={styles.panels}>
          <ul className={styles.calls} aria-label="调用记录">
            {rows.map(({ id, order, status, httpStatus, duration, time }) => (
              <li key={id}>
                <button
                  type="button"
                  className={styles.call}
                  aria-label={`查看 ${order} · ${httpStatus ?? methodOutcomeLabels[status]}`}
                  aria-controls={detail}
                  aria-pressed={id === selectedId}
                  onClick={() => setSelectedId(id)}
                >
                  <strong className={styles.order}>{order}</strong>
                  <span
                    className={`${dialogStyles.dialogStatus} ${styles.status}`}
                    data-state={status}
                  >
                    {httpStatus ?? methodOutcomeLabels[status]}
                  </span>
                  <span className={styles.time}>{time}</span>
                  <span className={styles.duration}>{duration}</span>
                </button>
              </li>
            ))}
          </ul>
          <section id={detail} className={styles.detail} aria-label="选中调用详情">
            {selected ? (
              <>
                <h4>
                  {selected.queueEvent ? '执行' : '调用'} {selected.order}
                  {selected.queueEvent?.attempt
                    ? ` · 第 ${selected.queueEvent.attempt} 次尝试`
                    : ''}
                </h4>
                <TraceLogContent
                  key={selected.id}
                  traceId={traceId}
                  entryId={selected.entryId}
                  range={range}
                />
              </>
            ) : (
              <p className={styles.empty}>选择一条调用查看详情</p>
            )}
          </section>
        </div>
      </div>
    </dialog>
  );
}
