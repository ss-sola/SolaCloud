import { useDeferredValue, useMemo, useState } from 'react';
import canvas from './ApiMethodCanvas.module.css';
import styles from './ApiMethodDiagram.module.css';

export function TraceMethodFilter({
  id,
  methods,
  excluded,
  onToggle,
  onClear,
  onLocate,
  onClose,
}: {
  id: string;
  methods: ReadonlyArray<{ name: string; count: number; visibleId?: string }>;
  excluded: ReadonlySet<string>;
  onToggle: (name: string) => void;
  onClear: () => void;
  onLocate: (id: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const matches = useMemo(() => {
    const terms = deferredSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return methods.filter(({ name }) => terms.every((term) => name.toLowerCase().includes(term)));
  }, [deferredSearch, methods]);

  return (
    <section id={id} aria-label="过滤方法" className={`${styles.filter} ${canvas.filterPanel}`}>
      <div className={styles.filterBar}>
        <input
          type="search"
          aria-label="搜索方法"
          placeholder="搜索方法名"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button type="button" onClick={onClear} disabled={!excluded.size}>
          清除过滤
        </button>
        <button type="button" aria-label="关闭方法过滤" onClick={onClose}>
          关闭
        </button>
      </div>
      <p>勾选可隐藏该方法的所有调用。</p>
      <div className={styles.filterList}>
        {matches.map(({ name, count, visibleId }) => (
          <div key={name} className={styles.filterRow}>
            <label>
              <input
                type="checkbox"
                checked={excluded.has(name)}
                aria-label={`隐藏 ${name}`}
                onChange={() => onToggle(name)}
              />
              <span>
                <strong>{name}</strong>
                <small>{count} 次调用</small>
              </span>
            </label>
            <button
              type="button"
              aria-label={`定位 ${name}`}
              disabled={!visibleId}
              onClick={() => visibleId && onLocate(visibleId)}
            >
              定位
            </button>
          </div>
        ))}
        {!matches.length && <p>没有匹配的方法。</p>}
      </div>
    </section>
  );
}
