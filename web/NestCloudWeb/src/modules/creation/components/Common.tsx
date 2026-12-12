import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Landscape } from '../utils/Landscape';
import { CreationUtil } from '../utils/CreationUtil';
import mark from '../assets/mark.svg';
import mascot from '../assets/mascot.svg';

/** 使用公开昵称或作品标题，离开分享路由时还原应用原有标题。 */
export function usePublicTitle(title?: string) {
  useEffect(() => {
    if (!title) return;
    const previous = window.document.title;
    window.document.title = title + ' · SolaCloud';
    return () => {
      window.document.title = previous;
    };
  }, [title]);
}

const paths = {
  note: 'M5 3h14v12l-6 6H5z M13 21v-6h6 M8 8h8M8 12h4',
  article: 'M5 3h10l4 4v14H5z M14 3v6h5 M8 12h8M8 16h6',
  work: 'm12 3 10 5-10 5L2 8z M2 12l10 5 10-5 M2 16l10 5 10-5',
  edit: 'm5 15 12-12 4 4-12 12-6 2z M14 6l4 4',
  draft: 'M7 4h10l1 3H6z M5 7H3v14h18V7h-2 M9 12h6',
  search: 'M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M16 16l5 5',
  share: 'M5 11H3v10h18V11h-2 M12 15V3m-5 5 5-5 5 5',
  eye: 'M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  close: 'm6 6 12 12M18 6 6 18',
  left: 'M20 12H4m7-7-7 7 7 7',
  arrow: 'M5 19 19 5M6 5h13v13',
  next: 'm9 5 7 7-7 7',
  prev: 'm15 5-7 7 7 7',
  up: 'm5 15 7-7 7 7',
  down: 'm5 9 7 7 7-7',
  image: 'M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5M16 9h.1',
  video: 'M3 5h13v14H3z M16 10l5-3v10l-5-3',
  html: 'm7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  compare: 'M3 5h5M3 5v14h5m8 0h5V5h-5M12 2v20M8 9l-3 3 3 3m8-6 3 3-3 3',
  link: 'M10 14l4-4M8 11 5 14a4 4 0 0 0 6 6l3-3M16 13l3-3a4 4 0 0 0-6-6l-3 3',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 6v6l4 2',
  weights:
    'M2 7h6m4 0h10M2 17h10m4 0h6 M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M16 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  plus: 'M12 4v16M4 12h16',
  play: 'M6 4l13 8-13 8z',
  pause: 'M8 4v16M16 4v16',
  repeat: 'M4 10a8 8 0 1 1 2 8 M4 4v6h6',
  more: 'M5 12h.4M12 12h.4M19 12h.4',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  check: 'm4 12 5 5L20 6',
  text: 'M4 8V5h16v3m-8-3v14M8 19h8',
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 17 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={name === 'more' ? 3 : 1.7}
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="cr-brand">
      <img src={mark} alt="" />
      SolaCloud
    </span>
  );
}

export function Avatar() {
  return <img className="cr-avatar" src={mascot} alt="" />;
}

export function Scene({ minutes, className }: { minutes?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el || !window.CanvasRenderingContext2D || !el.getContext('2d')) return;
    const draw = () => (minutes == null ? Landscape.sketch(el) : Landscape.paint(el, minutes));
    draw();
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(draw);
    observer.observe(el);
    return () => observer.disconnect();
  }, [minutes]);
  return <canvas className={className} ref={canvas} aria-hidden="true" />;
}

export function Dialog({
  title,
  children,
  close,
  wide,
  busy,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (dialog.showModal) dialog.showModal();
    else dialog.open = true;
    return () => dialog.close?.();
  }, []);
  return (
    <dialog
      className={'cr-dialog' + (wide ? ' cr-wide' : '')}
      aria-labelledby={id}
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) close();
      }}
    >
      <section>
        <div className="cr-row cr-between cr-dialog-title">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="cr-icon"
            aria-label="关闭"
            disabled={busy}
            onClick={close}
          >
            <Icon name="close" size={21} />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}

export function Share({ path, label = '分享' }: { path: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const url = new URL(path, window.location.origin).href;
  return (
    <>
      <button
        type="button"
        className="cr-icon"
        aria-label={label}
        title={label}
        onClick={() => {
          setStatus('');
          setOpen(true);
        }}
      >
        <Icon name="share" />
      </button>
      {open && (
        <Dialog title="分享链接" close={() => setOpen(false)}>
          <p className="cr-hint">任何拿到链接的人都能查看当前公开内容。</p>
          <input
            className="cr-field"
            aria-label="分享链接"
            readOnly
            value={url}
            onFocus={(event) => event.target.select()}
          />
          <div className="cr-row cr-between cr-dialog-actions">
            <span className="cr-hint" role="status">
              {status}
            </span>
            <button
              type="button"
              className="cr-primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                  setStatus('已复制');
                } catch {
                  setStatus('请选中上方链接手动复制');
                }
              }}
            >
              复制链接
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function Failure({
  error,
  retry,
  guest = false,
}: {
  error: unknown;
  retry?: () => void;
  guest?: boolean;
}) {
  return (
    <div className="cr-empty" role="alert">
      <Icon name="note" size={30} />
      <h2>{guest ? '内容暂不可访问' : '暂时无法加载'}</h2>
      <p>
        {guest
          ? '内容可能已转为私密、被删除，或链接有误。'
          : error instanceof Error
            ? error.message
            : '请稍后重试'}
      </p>
      {retry && (
        <button className="cr-secondary" onClick={retry}>
          重新加载
        </button>
      )}
    </div>
  );
}

export function SafeLink({ href, children }: { href?: string; children: ReactNode }) {
  const url = CreationUtil.safeLink(href);
  return url ? (
    <a className="cr-external" href={url} rel="noopener noreferrer nofollow" target="_blank">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}
