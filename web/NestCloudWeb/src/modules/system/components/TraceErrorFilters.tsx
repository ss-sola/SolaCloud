import { useId, useState, type FormEvent } from 'react';
import type { TraceErrorFiltersValue, TraceLogScope } from '../api/traceLogApi';
import { TraceDateRangePicker } from './TraceDateRangePicker';
import styles from './TraceErrorFilters.module.css';

const TRACE_ID_PATTERN = /^[a-f0-9]{32}$/i;
const ZERO_TRACE_ID = '0'.repeat(32);

export function localToday() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}

export function dateRangeError(startDate: string, endDate: string, today: string) {
  if (!startDate && !endDate) return '';
  if (!startDate || !endDate) return '请选择开始日期和结束日期。';
  if (startDate > endDate) return '开始日期不能晚于结束日期。';
  if (endDate > today) return '结束日期不能晚于今天。';
  return '';
}

type ErrorKind = NonNullable<TraceErrorFiltersValue['kind']>;

const kindOptions: Record<ErrorKind, string> = {
  http: 'HTTP 错误',
  rpc: 'RPC 失败',
  method: '方法失败',
  log: '错误日志',
};

interface TraceErrorFiltersProps {
  filters: TraceErrorFiltersValue;
  jobs?: string[];
  onApply: (filters: TraceErrorFiltersValue) => void;
  onOpenTrace: (traceId: string, range: TraceLogScope) => void;
  disabled?: boolean;
}

export function TraceErrorFilters({
  filters,
  jobs,
  onApply,
  onOpenTrace,
  disabled,
}: TraceErrorFiltersProps) {
  const formId = useId();
  const [search, setSearch] = useState(filters.service ?? '');
  const [job, setJob] = useState(filters.job ?? '');
  const [traceError, setTraceError] = useState('');
  const [kind, setKind] = useState<ErrorKind | ''>(filters.kind ?? '');
  const [status, setStatus] = useState(filters.status?.toString() ?? '');
  const [startDate, setStartDate] = useState(filters.startDate ?? '');
  const [endDate, setEndDate] = useState(filters.endDate ?? '');
  const [dateError, setDateError] = useState('');
  const searchValue = search.trim();
  const hasTraceIdShape = TRACE_ID_PATTERN.test(searchValue);
  const today = localToday();

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rangeError = dateRangeError(startDate, endDate, localToday());
    setDateError(rangeError);
    if (rangeError) return;
    const range: TraceLogScope = startDate && endDate ? { startDate, endDate } : {};
    if (job) range.job = job;
    if (hasTraceIdShape) {
      if (searchValue === ZERO_TRACE_ID) {
        setTraceError('请输入非全零的 traceId。');
      } else {
        onOpenTrace(searchValue.toLowerCase(), range);
      }
      return;
    }
    const value: TraceErrorFiltersValue = { ...range };
    if (searchValue) value.service = searchValue;
    if (kind) value.kind = kind;
    if (status) value.status = Number(status);
    onApply(value);
  }

  function reset() {
    setSearch('');
    setJob('');
    setTraceError('');
    setKind('');
    setStatus('');
    setStartDate('');
    setEndDate('');
    setDateError('');
    onApply({});
  }

  return (
    <form className={styles.form} aria-label="错误链路筛选" onSubmit={apply}>
      <fieldset className={styles.fields} disabled={disabled}>
        {jobs && jobs.length > 1 ? (
          <div className={styles.field}>
            <label htmlFor={`${formId}-job`}>日志来源</label>
            <select
              id={`${formId}-job`}
              className="form-select form-select-sm"
              value={job}
              onChange={(event) => setJob(event.target.value)}
            >
              {jobs.map((source, index) => (
                <option key={source} value={index === 0 ? '' : source}>
                  {source}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className={`${styles.field} ${styles.service}`}>
          <label htmlFor={`${formId}-search`}>服务名或 traceId</label>
          <input
            id={`${formId}-search`}
            className={`form-control form-control-sm${traceError ? ' is-invalid' : ''}`}
            type="text"
            placeholder="输入完整服务名或 32 位 traceId"
            value={search}
            aria-invalid={Boolean(traceError)}
            aria-describedby={traceError ? `${formId}-trace-error` : undefined}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setSearch(event.target.value);
              setTraceError('');
            }}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={`${formId}-kind`}>错误类型</label>
          <select
            id={`${formId}-kind`}
            className="form-select form-select-sm"
            value={kind}
            onChange={(event) => setKind(event.target.value as ErrorKind | '')}
          >
            <option value="">全部类型</option>
            {Object.entries(kindOptions).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <label className={`${styles.field} ${styles.status}`}>
          <span>HTTP 状态码</span>
          <input
            className="form-control form-control-sm"
            type="number"
            min={400}
            max={599}
            step={1}
            inputMode="numeric"
            placeholder="全部"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          />
        </label>
        <div className={styles.dates}>
          <TraceDateRangePicker
            value={{ startDate: startDate || undefined, endDate: endDate || undefined }}
            today={today}
            invalid={Boolean(dateError)}
            errorId={dateError ? `${formId}-date-error` : undefined}
            onChange={(range) => {
              setStartDate(range.startDate ?? '');
              setEndDate(range.endDate ?? '');
              setDateError('');
            }}
          />
        </div>
        <div className={styles.actions}>
          <button type="submit" className="btn btn-sm btn-success" formNoValidate={hasTraceIdShape}>
            查询
          </button>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={reset}>
            重置
          </button>
        </div>
      </fieldset>
      {traceError ? (
        <p id={`${formId}-trace-error`} className={styles.error} role="alert">
          {traceError}
        </p>
      ) : null}
      {dateError ? (
        <p id={`${formId}-date-error`} className={styles.error} role="alert">
          {dateError}
        </p>
      ) : null}
    </form>
  );
}
