import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  TraceStepPlayback,
  useTraceStepPlayback,
  type TracePlaybackStep,
} from '../modules/system/components/TraceStepPlayback';
import { buildTraceCallTree } from '../modules/system/utils/traceLogPresentation';

interface RecordedCall {
  number: number;
  at: number;
  duration?: number;
  visualId?: string;
  edgeId?: string;
  failed?: boolean;
  missingStart?: boolean;
}

function recordedSteps(calls: RecordedCall[]) {
  const originMs = 1795269821000;
  const entries = calls.map(({ number, at, duration, failed, missingStart }) => ({
    entryId: `call-${number}`,
    timestampNs: String(BigInt(originMs + at) * 1000000n),
    service: 'middleware-service',
    instance: 'local',
    instanceAddress: null,
    level: 'INFO',
    message:
      '[time] INFO [TraceMethod] ' +
      JSON.stringify({
        kind: 'method',
        name: 'FileService.load',
        startedAtMs: missingStart ? undefined : originMs + at,
        durationMs: duration,
        outcome: failed ? 'failed' : 'succeeded',
      }),
  }));
  const nodes = new Map(buildTraceCallTree(entries).map((node) => [node.row.entry.entryId, node]));
  return calls.map(({ number, visualId, edgeId }) => ({
    number,
    node: nodes.get(`call-${number}`)!,
    visualId: visualId ?? 'shared-method',
    edgeId,
  }));
}

function Player({
  steps,
  onManualStep,
}: {
  steps: readonly TracePlaybackStep[];
  onManualStep?: (step: TracePlaybackStep) => void;
}) {
  const playback = useTraceStepPlayback(steps, onManualStep);
  return (
    <>
      <TraceStepPlayback playback={playback} />
      <output data-testid="nodes">{JSON.stringify(Object.fromEntries(playback.nodeStates))}</output>
      <output data-testid="edges">{JSON.stringify(Object.fromEntries(playback.edgeStates))}</output>
    </>
  );
}

function click(label: string) {
  fireEvent.click(screen.getByRole('button', { name: label }));
}

function advanceTime(ms: number) {
  act(() => vi.advanceTimersByTime(ms));
}

afterEach(() => vi.useRealTimers());

it('uses actual start and end times, keeps overlapping calls active, and resets when playback ends', () => {
  vi.useFakeTimers();
  render(
    <Player
      steps={recordedSteps([
        { number: 3, at: 0, duration: 140, edgeId: 'shared-edge' },
        { number: 6, at: 40, duration: 12, failed: true, edgeId: 'shared-edge' },
        { number: 9, at: 71, duration: 3, visualId: 'parallel-method', edgeId: 'parallel-edge' },
      ])}
    />,
  );
  const progress = screen.getByRole('status', { name: '步骤进度' });
  expect(progress).toHaveTextContent('0 / 3');
  click('步骤播放');
  expect(screen.getByTitle('#3 FileService.load')).toBeVisible();
  advanceTime(39);
  expect(progress).toHaveTextContent('1 / 3');
  advanceTime(1);
  expect(screen.getByTitle('#6 FileService.load')).toBeVisible();
  advanceTime(12);
  expect(screen.getByTestId('nodes')).toHaveTextContent('{"shared-method":"running"}');
  expect(screen.getByTestId('edges')).toHaveTextContent('{"shared-edge":"running"}');
  advanceTime(19);
  expect(screen.getByTitle('#9 FileService.load')).toBeVisible();
  expect(screen.getByTestId('nodes')).toHaveTextContent(
    '{"shared-method":"running","parallel-method":"running"}',
  );
  advanceTime(3);
  expect(screen.getByTestId('nodes')).toHaveTextContent('"parallel-method":"succeeded"');
  expect(screen.getByRole('button', { name: '下一步' })).toBeDisabled();
  advanceTime(65);
  expect(screen.getByRole('button', { name: '暂停' })).toBeEnabled();
  advanceTime(1);
  expect(progress).toHaveTextContent('0 / 3');
  expect(screen.getByTestId('nodes')).toHaveTextContent('{}');
  expect(screen.getByTestId('edges')).toHaveTextContent('{}');
  click('步骤播放');
  expect(screen.getByTitle('#3 FileService.load')).toBeVisible();
});

it('pauses between boundaries without losing time and supports manual traversal and reset', () => {
  vi.useFakeTimers();
  const onManualStep = vi.fn();
  const steps = recordedSteps([
    { number: 3, at: 0, duration: 140 },
    { number: 6, at: 40, duration: 12 },
    { number: 9, at: 71, duration: 16 },
  ]);
  render(<Player steps={steps} onManualStep={onManualStep} />);
  const progress = screen.getByRole('status', { name: '步骤进度' });
  click('步骤播放');
  advanceTime(19);
  click('暂停');
  advanceTime(80);
  expect(progress).toHaveTextContent('1 / 3');
  click('步骤播放');
  advanceTime(20);
  expect(progress).toHaveTextContent('1 / 3');
  advanceTime(1);
  expect(progress).toHaveTextContent('2 / 3');
  expect(onManualStep).not.toHaveBeenCalled();
  click('上一步');
  expect(progress).toHaveTextContent('1 / 3');
  expect(onManualStep).toHaveBeenNthCalledWith(1, steps[0]);
  click('下一步');
  expect(screen.getByTitle('#6 FileService.load')).toBeVisible();
  expect(onManualStep).toHaveBeenNthCalledWith(2, steps[1]);
  click('重置');
  advanceTime(200);
  expect(progress).toHaveTextContent('0 / 3');
  expect(screen.queryByTitle('#3 FileService.load')).not.toBeInTheDocument();
  expect(onManualStep).toHaveBeenCalledTimes(2);
});

it('allows manual selection of equal-time calls and does not invent durations for old logs', () => {
  vi.useFakeTimers();
  render(
    <Player
      steps={recordedSteps([
        { number: 4, at: 0 },
        { number: 8, at: 0, duration: 500, missingStart: true, failed: true },
      ])}
    />,
  );
  click('下一步');
  expect(screen.getByTitle('#4 FileService.load')).toBeVisible();
  expect(screen.getByTestId('nodes')).toHaveTextContent('{"shared-method":"succeeded"}');
  click('下一步');
  expect(screen.getByTitle('#8 FileService.load')).toBeVisible();
  expect(screen.getByTestId('nodes')).toHaveTextContent('{"shared-method":"failed"}');
  advanceTime(1000);
  expect(screen.getByRole('status', { name: '步骤进度' })).toHaveTextContent('2 / 2');
  click('重新播放');
  expect(screen.getByRole('status', { name: '步骤进度' })).toHaveTextContent('0 / 2');
  expect(screen.getByRole('button', { name: '步骤播放' })).toBeEnabled();
});

it('clears the playing step and timer when the visible track changes', () => {
  vi.useFakeTimers();
  const original = recordedSteps([
    { number: 2, at: 0, duration: 100 },
    { number: 4, at: 20 },
  ]);
  const changed = recordedSteps([{ number: 7, at: 0 }]);
  const result = render(<Player steps={original} />);
  click('步骤播放');
  result.rerender(<Player steps={changed} />);
  advanceTime(100);
  expect(screen.getByRole('status', { name: '步骤进度' })).toHaveTextContent('0 / 1');
  expect(screen.queryByTitle('#2 FileService.load')).not.toBeInTheDocument();

  result.rerender(<Player steps={original} />);
  expect(screen.getByRole('status', { name: '步骤进度' })).toHaveTextContent('0 / 2');
  click('步骤播放');
  result.unmount();
  expect(vi.getTimerCount()).toBe(0);
});
