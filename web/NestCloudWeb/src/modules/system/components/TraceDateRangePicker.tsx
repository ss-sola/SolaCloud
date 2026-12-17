import { useTraceSource } from '../api/fileTraceSource';
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { TraceDateRange } from '../api/traceLogApi';
import styles from './TraceDateRangePicker.module.css';

const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const dayOffsets: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

function toDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function toDateLabel(date: Date) {
  return date.toISOString().slice(0, 10);
}

function startOfMonth(value: string) {
  return `${value.slice(0, 7)}-01`;
}

function shiftDay(value: string, offset: number) {
  const date = toDate(value);
  date.setUTCDate(date.getUTCDate() + offset);
  return toDateLabel(date);
}

function shiftMonth(value: string, offset: number) {
  const date = toDate(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return toDateLabel(date);
}

function weekdayIndex(value: string) {
  return (toDate(value).getUTCDay() + 6) % 7;
}

function monthWeeks(month: string) {
  const first = shiftDay(month, -weekdayIndex(month));
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => shiftDay(first, week * 7 + day)),
  );
}

function orderedRange(first: string, second: string) {
  return first <= second
    ? { startDate: first, endDate: second }
    : { startDate: second, endDate: first };
}

interface TraceDateRangePickerProps {
  value: TraceDateRange;
  today: string;
  onChange: (value: TraceDateRange) => void;
  invalid?: boolean;
  errorId?: string;
}

export function TraceDateRangePicker({
  value,
  today,
  onChange,
  invalid,
  errorId,
}: TraceDateRangePickerProps) {
  const { file } = useTraceSource();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const focusNext = useRef(false);
  const [open, setOpen] = useState(false);
  const [focusedDate, setFocusedDate] = useState(today);
  const [pendingStart, setPendingStart] = useState<string>();
  const [hoverDate, setHoverDate] = useState<string>();
  const month = startOfMonth(focusedDate);
  const hasRange = Boolean(value.startDate && value.endDate);
  const { startDate, endDate } = pendingStart
    ? orderedRange(pendingStart, hoverDate ?? pendingStart)
    : value;

  useLayoutEffect(() => {
    const button = trigger.current;
    const calendar = panel.current;
    if (!open || !button || !calendar) return;

    const place = () => {
      const anchor = button.getBoundingClientRect();
      const width = calendar.offsetWidth;
      const height = calendar.offsetHeight;
      const edge = 10;
      const gap = 8;
      const left = Math.max(edge, Math.min(anchor.left, window.innerWidth - width - edge));
      const fitsBelow = anchor.bottom + gap + height <= window.innerHeight - edge;
      const preferredTop =
        fitsBelow || anchor.top < height + gap + edge
          ? anchor.bottom + gap
          : anchor.top - height - gap;
      const top = Math.max(edge, Math.min(preferredTop, window.innerHeight - height - edge));
      Object.assign(calendar.style, { left: `${left}px`, top: `${top}px` });
    };

    const dismissOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !button.contains(event.target) &&
        !calendar.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    place();
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    resize?.observe(button);
    resize?.observe(calendar);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('pointerdown', dismissOutside);
    return () => {
      resize?.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('pointerdown', dismissOutside);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !focusNext.current) return;
    focusNext.current = false;
    panel.current?.querySelector<HTMLButtonElement>(`[data-day="${focusedDate}"]`)?.focus();
  }, [open, focusedDate]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function toggle() {
    if (open) {
      close();
      return;
    }
    setPendingStart(undefined);
    setHoverDate(undefined);
    const target = value.endDate || value.startDate || today;
    setFocusedDate(target > today ? today : target);
    focusNext.current = true;
    setOpen(true);
  }

  function selectDate(day: string) {
    if (pendingStart) {
      onChange(orderedRange(pendingStart, day));
      close();
    } else {
      setPendingStart(day);
      setHoverDate(undefined);
      focusNext.current = startOfMonth(day) !== month;
      setFocusedDate(day);
    }
  }

  function changeMonth(offset: number) {
    const day = shiftMonth(focusedDate, offset);
    if (offset > 0 && startOfMonth(day) === startOfMonth(today)) focusNext.current = true;
    setFocusedDate(day > today ? today : day);
    setHoverDate(undefined);
  }

  function navigateDays(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    let target = day;
    if (event.key in dayOffsets) target = shiftDay(day, dayOffsets[event.key]);
    else if (event.key === 'Home') target = shiftDay(day, -weekdayIndex(day));
    else if (event.key === 'End') target = shiftDay(day, 6 - weekdayIndex(day));
    else if (event.key === 'PageUp') target = shiftMonth(day, event.shiftKey ? -12 : -1);
    else if (event.key === 'PageDown') target = shiftMonth(day, event.shiftKey ? 12 : 1);
    else return;

    event.preventDefault();
    if (target > today) target = today;
    if (target === day) return;
    focusNext.current = true;
    setFocusedDate(target);
    if (pendingStart) setHoverDate(target);
  }

  const monthLabel = new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(toDate(month));

  return (
    <div className={styles.picker}>
      <label id={`${id}-label`} htmlFor={`${id}-trigger`} className={styles.label}>
        日期范围
      </label>
      <button
        ref={trigger}
        id={`${id}-trigger`}
        type="button"
        className={styles.trigger}
        aria-labelledby={`${id}-label`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-calendar` : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={[`${id}-value`, errorId].filter(Boolean).join(' ')}
        data-selected={hasRange}
        onClick={toggle}
      >
        <span className={styles.calendarIcon} aria-hidden="true" />
        <span className={styles.triggerValue} id={`${id}-value`}>
          {hasRange ? (
            <>
              <time>{value.startDate}</time>
              <span aria-hidden="true">至</span>
              <time>{value.endDate}</time>
            </>
          ) : file ? (
            '文件全部日期'
          ) : (
            '最近 24 小时'
          )}
        </span>
        <span className={styles.chevron} aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            ref={panel}
            id={`${id}-calendar`}
            className={styles.calendar}
            role="dialog"
            aria-label="选择日期范围"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                close();
              }
            }}
            onBlur={(event) => {
              const next = event.relatedTarget;
              if (
                next instanceof Node &&
                !event.currentTarget.contains(next) &&
                !trigger.current?.contains(next)
              ) {
                setOpen(false);
              }
            }}
          >
            <div className={styles.monthBar}>
              <button
                type="button"
                className={styles.navigation}
                aria-label="上个月"
                onClick={() => changeMonth(-1)}
              >
                ‹
              </button>
              <span id={`${id}-month`} className={styles.monthTitle} aria-live="polite">
                {monthLabel}
              </span>
              <button
                type="button"
                className={styles.navigation}
                aria-label="下个月"
                disabled={month === startOfMonth(today)}
                onClick={() => changeMonth(1)}
              >
                ›
              </button>
            </div>

            <div
              role="grid"
              aria-labelledby={`${id}-month`}
              onPointerLeave={() => setHoverDate(undefined)}
            >
              <div className={styles.weekdays} role="row">
                {weekdays.map((day) => (
                  <span key={day} role="columnheader" aria-label={`星期${day}`}>
                    {day}
                  </span>
                ))}
              </div>
              {monthWeeks(month).map((week) => (
                <div key={week[0]} className={styles.week} role="row">
                  {week.map((day) => {
                    const inRange = Boolean(
                      startDate && endDate && day >= startDate && day <= endDate,
                    );
                    const endpoint = day === startDate || day === endDate;
                    const previewEndpoint = Boolean(
                      pendingStart && day !== pendingStart && endpoint,
                    );
                    return (
                      <div
                        key={day}
                        className={styles.dayCell}
                        role="gridcell"
                        aria-selected={inRange}
                        data-in-range={inRange}
                        data-start={day === startDate}
                        data-end={day === endDate}
                      >
                        <button
                          type="button"
                          className={styles.day}
                          aria-label={day}
                          aria-current={day === today ? 'date' : undefined}
                          data-day={day}
                          data-outside={startOfMonth(day) !== month}
                          data-endpoint={endpoint && !previewEndpoint}
                          data-preview={previewEndpoint}
                          disabled={day > today}
                          tabIndex={day === focusedDate ? 0 : -1}
                          onPointerEnter={() => pendingStart && day <= today && setHoverDate(day)}
                          onClick={() => selectDate(day)}
                          onKeyDown={(event) => navigateDays(event, day)}
                        >
                          {Number(day.slice(-2))}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className={styles.footer}>
              <span role="status">{pendingStart ? '选择结束日期' : '选择开始日期'}</span>
              {hasRange || pendingStart ? (
                <button
                  type="button"
                  className={styles.clear}
                  onClick={() => {
                    onChange({});
                    close();
                  }}
                >
                  清除日期
                </button>
              ) : null}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
