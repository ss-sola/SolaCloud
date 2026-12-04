import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDuration } from '../utils/apiCallTrace';
import {
  formatTraceRequest,
  queuePhaseLabels,
  traceCallStatus,
  type TraceCallNode,
} from '../utils/traceLogPresentation';
import styles from './TraceStepPlayback.module.css';

export interface TracePlaybackStep {
  number: number;
  node: TraceCallNode;
  visualId: string;
  edgeId?: string;
}

export type TracePlaybackStatus = 'running' | 'succeeded' | 'failed' | 'neutral';

interface PlaybackRun {
  startedAt: number;
  offsetMs: number;
}

interface PlaybackPosition {
  steps: readonly TracePlaybackStep[];
  elapsedMs: number;
  engaged: boolean;
  manualIndex?: number;
  run?: PlaybackRun;
}

interface TimedStep {
  index: number;
  start: number;
  end: number;
  step: TracePlaybackStep;
  outcome: Exclude<TracePlaybackStatus, 'running'>;
}

const MAX_TIMER_MS = 2_147_483_647;

function createTimeline(steps: readonly TracePlaybackStep[]) {
  const origin = steps.reduce(
    (earliest, { node }) => (node.row.order < earliest ? node.row.order : earliest),
    steps[0]?.node.row.order ?? 0n,
  );
  const inOrder = steps.map((step, index): TimedStep => {
    const { row } = step.node;
    const start = Number(row.order - origin) / 1e6;
    const duration = row.parsed.fields?.durationMs;
    // A log timestamp without a recorded start is a point, not a measured interval.
    const length =
      row.hasStartTime && typeof duration === 'number' && Number.isFinite(duration) && duration > 0
        ? duration
        : 0;
    return {
      step,
      index,
      start,
      end: start + length,
      outcome: traceCallStatus(row.parsed, row.entry.level),
    };
  });
  const byTime = [...inOrder].sort(
    (left, right) => left.start - right.start || left.index - right.index,
  );
  const boundaries = [...new Set(inOrder.flatMap(({ start, end }) => [start, end]))].sort(
    (left, right) => left - right,
  );
  return { inOrder, byTime, boundaries, totalMs: boundaries.at(-1) ?? 0 };
}

interface PlaybackState {
  status: TracePlaybackStatus;
  end: number;
}

function addState(states: Map<string, PlaybackState>, id: string, state: PlaybackState) {
  const previous = states.get(id);
  if (previous?.status === 'running') return;
  if (state.status === 'running' || !previous || state.end >= previous.end) states.set(id, state);
}

function describeFrame({ byTime }: ReturnType<typeof createTimeline>, position: PlaybackPosition) {
  const nodes = new Map<string, PlaybackState>();
  const edges = new Map<string, PlaybackState>();
  const { engaged, elapsedMs, manualIndex } = position;
  let index = -1;
  if (engaged) {
    for (const timed of byTime) {
      if (timed.start > elapsedMs) break;
      if (timed.start === elapsedMs && manualIndex !== undefined && timed.index > manualIndex)
        continue;
      index = timed.index;
      const { step, end, outcome } = timed;
      const state: PlaybackState = { status: end > elapsedMs ? 'running' : outcome, end };
      addState(nodes, step.visualId, state);
      if (step.edgeId) addState(edges, step.edgeId, state);
    }
  }
  return {
    index: manualIndex ?? index,
    nodeStates: new Map([...nodes].map(([id, { status }]) => [id, status])),
    edgeStates: new Map([...edges].map(([id, { status }]) => [id, status])),
  };
}

function initialPosition(steps: readonly TracePlaybackStep[]): PlaybackPosition {
  return { steps, elapsedMs: 0, engaged: false };
}

function clockElapsed(run: PlaybackRun, totalMs: number) {
  return Math.min(totalMs, run.offsetMs + Math.max(0, performance.now() - run.startedAt));
}

export function useTraceStepPlayback(
  steps: readonly TracePlaybackStep[],
  onManualStep?: (step: TracePlaybackStep) => void,
) {
  const [savedPosition, setPosition] = useState(() => initialPosition(steps));
  const freshTrack = savedPosition.steps !== steps;
  const position = freshTrack ? initialPosition(steps) : savedPosition;
  if (freshTrack) setPosition(position);

  const timeline = useMemo(() => createTimeline(steps), [steps]);
  const { elapsedMs, engaged, run } = position;
  const { index, nodeStates, edgeStates } = useMemo(
    () => describeFrame(timeline, position),
    [timeline, position],
  );
  const playing = run !== undefined;
  const finished = engaged && !playing && elapsedMs >= timeline.totalMs;
  const finalIndex = steps.length - 1;
  const activeStep = index < 0 ? undefined : steps[index];
  const pause = useCallback(() => {
    setPosition((current) => {
      if (!current.run) return current;
      const elapsedMs = clockElapsed(current.run, timeline.totalMs);
      return elapsedMs >= timeline.totalMs
        ? initialPosition(current.steps)
        : { ...current, elapsedMs, run: undefined };
    });
  }, [timeline.totalMs]);
  const reset = useCallback(() => setPosition(initialPosition(steps)), [steps]);
  useEffect(() => {
    if (!run) return;
    const playbackRun = run;
    let boundaryIndex = 0;
    let timer: number | undefined;
    function tick() {
      const elapsedMs = clockElapsed(playbackRun, timeline.totalMs);
      setPosition((current) => {
        if (current.run !== playbackRun) return current;
        if (elapsedMs >= timeline.totalMs) return initialPosition(current.steps);
        return current.elapsedMs === elapsedMs ? current : { ...current, elapsedMs };
      });
      while (timeline.boundaries[boundaryIndex] <= elapsedMs) boundaryIndex++;
      const next = timeline.boundaries[boundaryIndex];
      if (next !== undefined) {
        timer = window.setTimeout(tick, Math.min(MAX_TIMER_MS, Math.ceil(next - elapsedMs)));
      }
    }
    tick();
    return () => window.clearTimeout(timer);
  }, [run, timeline]);

  function select(index: number) {
    const { start, step } = timeline.inOrder[index];
    setPosition({
      steps,
      elapsedMs: start,
      engaged: true,
      manualIndex: index,
    });
    onManualStep?.(step);
  }

  return {
    activeStep,
    nodeStates,
    edgeStates,
    elapsedMs,
    totalMs: timeline.totalMs,
    stepIndex: index,
    stepCount: steps.length,
    playing,
    finished,
    canPrevious: index > 0,
    canNext: index < finalIndex,
    pause,
    reset,
    playPause() {
      if (finalIndex < 0) return;
      if (playing) {
        pause();
        return;
      }
      const offsetMs = !engaged || finished ? 0 : elapsedMs;
      if (offsetMs >= timeline.totalMs) {
        reset();
        return;
      }
      setPosition({
        steps,
        elapsedMs: offsetMs,
        engaged: true,
        run: { offsetMs, startedAt: performance.now() },
      });
    },
    previous() {
      if (index > 0) select(index - 1);
    },
    next() {
      if (index < finalIndex) select(index + 1);
    },
  };
}

export function TraceStepPlayback({
  playback,
}: {
  playback: ReturnType<typeof useTraceStepPlayback>;
}) {
  const {
    activeStep,
    stepCount,
    stepIndex,
    playing,
    finished,
    canPrevious,
    canNext,
    elapsedMs,
    totalMs,
  } = playback;
  if (!stepCount) return null;

  const row = activeStep?.node.row;
  const queueEvent = row?.parsed.queueEvent;
  const callName = queueEvent
    ? [
        queuePhaseLabels[queueEvent.phase] + ' ' + queueEvent.name,
        queueEvent.attempt && `第 ${queueEvent.attempt} 次`,
      ]
        .filter(Boolean)
        .join(' · ')
    : row && (row.parsed.methodName ?? formatTraceRequest(row.parsed.fields) ?? row.entry.service);
  const activeLabel = activeStep ? `#${activeStep.number}${callName ? ` ${callName}` : ''}` : '';

  return (
    <div className={styles.player} role="group" aria-label="步骤播放">
      <div className={styles.controls}>
        <button type="button" onClick={playback.playPause} className={styles.primary}>
          {playing ? '暂停' : finished ? '重新播放' : '步骤播放'}
        </button>
        <button type="button" onClick={playback.previous} disabled={!canPrevious}>
          上一步
        </button>
        <button type="button" onClick={playback.next} disabled={!canNext}>
          下一步
        </button>
        <button type="button" onClick={playback.reset} disabled={!activeStep}>
          重置
        </button>
      </div>
      <div className={styles.readout}>
        <span
          className={styles.progress}
          role="status"
          aria-label="步骤进度"
          aria-live={playing ? 'off' : 'polite'}
        >
          {stepIndex + 1} / {stepCount}
        </span>
        <span className={styles.progress} aria-label="回放时间">
          {formatDuration(elapsedMs)} / {formatDuration(totalMs)}
        </span>
        {activeStep && (
          <span className={styles.step} title={activeLabel}>
            {activeLabel}
          </span>
        )}
      </div>
    </div>
  );
}
