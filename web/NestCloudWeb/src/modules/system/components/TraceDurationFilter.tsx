import styles from './TracePerformance.module.css';

export interface DurationFilter {
  value: string;
  onChange: (value: string) => void;
}

export function TraceDurationFilter({ value, onChange }: DurationFilter) {
  return (
    <div className={styles.durationFilter}>
      <label>
        最低耗时
        <input
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          placeholder="0"
          value={value}
          onChange={(event) => {
            const input = event.currentTarget;
            if (!input.value || input.valueAsNumber >= 0) onChange(input.value);
          }}
        />
        ms
      </label>
      <button
        type="button"
        disabled={!value}
        onClick={() => onChange('')}
        aria-label="清除耗时筛选"
      >
        清除
      </button>
    </div>
  );
}
