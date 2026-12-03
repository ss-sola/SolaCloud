import { memo, useEffect, useId, useRef, useState } from 'react';
import type { buildUniqueTraceCallGraph } from '../utils/traceLogPresentation';
import styles from './TraceFlowEdge.module.css';

type Edge = ReturnType<typeof buildUniqueTraceCallGraph>['edges'][number];
type PlaybackState = 'pending' | 'running' | 'succeeded' | 'failed' | 'neutral';
interface PlaybackProps {
  playbackState?: PlaybackState;
  playbackPaused?: boolean;
}

const TRAVEL_MS = [1700, 2200, 2800] as const;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

interface MethodInteraction {
  label: string;
  pressed: boolean;
  onPoint: (id?: string) => void;
  onToggle: (id: string, parentId: string) => void;
}

// Only visible rails need moving SVG elements. Share the observer across the diagram.
let visibility: IntersectionObserver | undefined;
const visibilityListeners = new Map<Element, (visible: boolean) => void>();

function observeEdge(edge: SVGGElement, onVisible: (visible: boolean) => void) {
  if (typeof IntersectionObserver === 'undefined') {
    onVisible(true);
    return;
  }
  visibility ??= new IntersectionObserver((entries) => {
    for (const entry of entries) {
      visibilityListeners.get(entry.target)?.(entry.isIntersecting);
    }
  });
  visibilityListeners.set(edge, onVisible);
  visibility.observe(edge);
  return () => {
    visibility?.unobserve(edge);
    visibilityListeners.delete(edge);
    if (visibilityListeners.size === 0) {
      visibility?.disconnect();
      visibility = undefined;
    }
  };
}

function phaseOffset(id: string, duration: number) {
  let value = 0;
  for (const character of id) value = (Math.imul(value, 31) + character.charCodeAt(0)) >>> 0;
  return value % duration;
}

export const TraceMethodEdge = memo(function TraceMethodEdge({
  edge,
  label,
  active,
  pressed,
  adjacent,
  dimmed,
  playbackState,
  playbackPaused,
  onPoint,
  onToggle,
}: MethodInteraction &
  PlaybackProps & {
    edge: Edge;
    active: boolean;
    adjacent: boolean;
    dimmed?: boolean;
  }) {
  return (
    <TraceEdge
      edge={edge}
      highlighted={active || adjacent}
      dimmed={dimmed}
      playbackState={playbackState}
      playbackPaused={playbackPaused}
      method={{ label, pressed, onPoint, onToggle }}
    />
  );
});

export const TraceFlowEdge = memo(function TraceFlowEdge({
  edge,
  selectedId,
  playbackState,
  playbackPaused,
}: PlaybackProps & {
  edge: Edge;
  selectedId?: string;
}) {
  const highlighted = selectedId === (edge.targetId ?? edge.id) || selectedId === edge.parentId;
  return (
    <TraceEdge
      edge={edge}
      highlighted={highlighted}
      dimmed={playbackState === undefined && !!selectedId && !highlighted}
      playbackState={playbackState}
      playbackPaused={playbackPaused}
    />
  );
});

function TraceEdge({
  edge,
  highlighted,
  dimmed,
  playbackState,
  playbackPaused,
  method,
}: PlaybackProps & {
  edge: Edge;
  highlighted: boolean;
  dimmed?: boolean;
  method?: MethodInteraction;
}) {
  const group = useRef<SVGGElement>(null);
  const [moving, setMoving] = useState(false);
  const pathId = useId();
  const clipId = pathId + '-gap';
  const trailId = pathId + '-trail';
  const glowId = pathId + '-glow';
  const crossesService = edge.kind === 'between';
  const portRadius = crossesService || method ? 3 : 6;
  const omitted = edge.viaHidden ? `省略 ${edge.viaHidden} 个中间步骤` : undefined;
  const hint = method ? [method.label, omitted].filter(Boolean).join(' · ') : omitted;
  const left = edge.bounds?.left ?? Math.min(edge.from.x, edge.to.x, edge.gutterX ?? edge.from.x);
  const right = edge.bounds?.right ?? Math.max(edge.from.x, edge.to.x, edge.gutterX ?? edge.from.x);
  const top = edge.bounds ? edge.bounds.top - 6 : edge.from.y;
  const bottom = edge.bounds ? edge.bounds.bottom + 6 : edge.to.y;
  // Leave at least 90 drawing units per pulse so a short hop has a distinct leading light.
  const span = Math.hypot(edge.to.x - edge.from.x, edge.to.y - edge.from.y);
  const count = Math.max(1, Math.min(3, Math.floor(span / 90)));
  const duration = TRAVEL_MS[count - 1] * (edge.failed ? 2 : 1);
  const phase = phaseOffset(edge.id, duration);

  useEffect(() => {
    if (!group.current) return;
    const preference = window.matchMedia?.(REDUCED_MOTION);
    let inView = false;
    const sync = () => setMoving(inView && !preference?.matches);
    const unobserve = observeEdge(group.current, (visible) => {
      inView = visible;
      sync();
    });
    preference?.addEventListener('change', sync);
    return () => {
      unobserve?.();
      preference?.removeEventListener('change', sync);
    };
  }, []);

  return (
    <g
      ref={group}
      className={styles.edge}
      aria-hidden={method ? undefined : true}
      role={method ? 'button' : undefined}
      tabIndex={method ? 0 : undefined}
      aria-label={method ? `方法连线 ${hint}` : undefined}
      aria-pressed={method?.pressed}
      data-method-edge={method ? edge.id : undefined}
      data-crosses-service={crossesService}
      data-via-hidden={Boolean(edge.viaHidden)}
      data-failed={edge.failed}
      data-priority={edge.highPriority}
      data-highlight={highlighted}
      data-dimmed={dimmed}
      data-playback-state={playbackState}
      data-playback-paused={playbackPaused}
      onPointerEnter={method && (() => method.onPoint(edge.id))}
      onPointerLeave={method && (() => method.onPoint())}
      onFocus={method && (() => method.onPoint(edge.id))}
      onBlur={method && (() => method.onPoint())}
      onClick={method && (() => method.onToggle(edge.id, edge.parentId))}
      onKeyDown={
        method &&
        ((event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          method.onToggle(edge.id, edge.parentId);
        })
      }
    >
      {hint ? <title>{hint}</title> : null}
      <path className={styles.hit} d={edge.path} />
      <path d={edge.path} className={styles.halo} />
      <path d={edge.path} className={styles.glow} />
      <path id={pathId} d={edge.path} className={styles.track} />
      <defs>
        <linearGradient id={trailId}>
          <stop offset="0" stopColor="var(--signal-tail)" stopOpacity="0" />
          <stop offset=".42" stopColor="var(--signal-tail)" stopOpacity=".65" />
          <stop offset=".80" stopColor="var(--signal)" />
          <stop offset="1" stopColor="var(--core)" />
        </linearGradient>
        <radialGradient id={glowId}>
          <stop stopColor="var(--signal)" stopOpacity=".84" />
          <stop offset=".42" stopColor="var(--signal)" stopOpacity=".44" />
          <stop offset="1" stopColor="var(--signal)" stopOpacity="0" />
        </radialGradient>
        <clipPath id={clipId}>
          <rect
            x={left - 20}
            y={top}
            width={right - left + 40}
            height={Math.max(0, bottom - top)}
          />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {moving && playbackState === 'running' && (
          <path className={styles.playbackPulse} d={edge.path} pathLength="100" />
        )}
        {moving &&
          playbackState === undefined &&
          Array.from({ length: count }, (_, index) => {
            const begin = `-${(phase + (index * duration) / count) % duration}ms`;
            return (
              <g key={index} data-trace-flow="" className={styles.particle}>
                <animateMotion
                  dur={`${duration}ms`}
                  begin={begin}
                  repeatCount="indefinite"
                  rotate="auto"
                >
                  <mpath href={`#${pathId}`} />
                </animateMotion>
                <animate
                  attributeName="opacity"
                  values="0;1;1;0"
                  keyTimes="0;.06;.94;1"
                  dur={`${duration}ms`}
                  begin={begin}
                  repeatCount="indefinite"
                />
                <ellipse cx="-1" rx="9" ry="5.5" fill={`url(#${glowId})`} />
                <path
                  d="M -16 0 Q -9 -.7 -2.5 -2.1 Q 1.5 -2.3 2 0 Q 1.5 2.3 -2.5 2.1 Q -9 .7 -16 0 Z"
                  fill={`url(#${trailId})`}
                />
                <circle className={styles.core} r="2.7" />
              </g>
            );
          })}
      </g>
      <circle className={styles.port} cx={edge.from.x} cy={edge.from.y} r={portRadius} />
      <circle className={styles.port} cx={edge.to.x} cy={edge.to.y} r={portRadius} />
    </g>
  );
}
