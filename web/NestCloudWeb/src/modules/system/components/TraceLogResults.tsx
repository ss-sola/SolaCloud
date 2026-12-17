import { TraceDurationFilter, type DurationFilter } from './TraceDurationFilter';
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { TraceLogEntry, TraceLogScope } from '../api/traceLogApi';
import {
  MAX_TRACE_ZOOM,
  MIN_TRACE_ZOOM,
  useTraceDiagramCamera,
} from '../hooks/useTraceDiagramCamera';
import { formatTraceLogTime } from '../utils/formatters';
import {
  buildTraceCallTree,
  buildTraceCallView,
  buildUniqueTraceCallGraph,
  formatTraceRequest,
  listUncollectedTargets,
  methodOutcomeLabels,
  queuePhaseLabels,
  summarizeTraceLog,
  traceCallStatus,
  traceNodeKind,
  type TraceCallNode,
} from '../utils/traceLogPresentation';
import nodeStyles from './TraceGraphNodes.module.css';
import styles from './TraceLogResults.module.css';
import canvasStyles from './ApiMethodCanvas.module.css';
import { TraceFlowEdge, TraceMethodEdge } from './TraceFlowEdge';
import { TraceLogContent, TraceLogDetails } from './TraceLogDetails';
import { TraceMethodFilter } from './TraceMethodFilter';
import { RepeatedTraceCallsDialog } from './RepeatedTraceCallsDialog';
import {
  TraceStepPlayback,
  useTraceStepPlayback,
  type TracePlaybackStatus,
  type TracePlaybackStep,
} from './TraceStepPlayback';

type TraceGraph = ReturnType<typeof buildUniqueTraceCallGraph>;
type PlaybackNodeStatus = TracePlaybackStatus | 'pending';

const playbackStatusLabels: Record<PlaybackNodeStatus, string> = {
  pending: '待执行',
  running: '执行中',
  succeeded: '已返回',
  failed: '异常',
  neutral: '结果未知',
};

interface RepeatedCallSummary {
  count: number;
  failed: number;
  allSucceeded: boolean;
  httpStatus?: number;
}

function traceNodeTitle({ row: { entry, parsed } }: TraceCallNode) {
  const { methodName, fields, context, queueEvent } = parsed;
  if (methodName) return methodName;
  if (queueEvent) {
    const { name, phase, queue, jobId } = queueEvent;
    return [queuePhaseLabels[phase], name, queue, jobId && `ID ${jobId}`]
      .filter(Boolean)
      .join(' · ');
  }
  const service =
    context === 'RemoteClientBase' ? (fields?.targetService ?? entry.service) : entry.service;
  return [service, formatTraceRequest(fields)].filter(Boolean).join(' · ') || '调用记录';
}

function summarizeRepeatedCalls(calls: readonly TraceCallNode[]): RepeatedCallSummary {
  const outcomes = calls.map(({ row }) => traceCallStatus(row.parsed, row.entry.level));
  const firstStatus = calls[0].row.parsed.fields?.status;
  return {
    count: calls.length,
    failed: outcomes.filter((outcome) => outcome === 'failed').length,
    allSucceeded: outcomes.every((outcome) => outcome === 'succeeded'),
    httpStatus: calls.every(({ row }) => row.parsed.fields?.status === firstStatus)
      ? firstStatus
      : undefined,
  };
}

export function TraceLogResults({
  traceId,
  range,
  entries,
  truncated,
  durationFilter,
}: {
  durationFilter?: DurationFilter;
  traceId: string;
  range?: TraceLogScope;
  entries: TraceLogEntry[];
  truncated: boolean;
}) {
  const [selection, setSelection] = useState<{ traceId: string; id: string; number: number }>();
  const [highlightedId, setHighlightedId] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const roots = useMemo(() => buildTraceCallTree(entries), [entries]);
  const missingTargets = listUncollectedTargets(entries);
  const selected = selection?.traceId === traceId ? findCall(roots, selection.id) : undefined;
  const select = useCallback(
    (id: string, number: number) => {
      setHighlightedId(id);
      setSelection({ traceId, id, number });
    },
    [traceId],
  );

  return (
    <div
      className={styles.results}
      data-expanded={expanded}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && expanded && !selected) setExpanded(false);
      }}
    >
      {missingTargets.length ? (
        <p className="small text-secondary mb-2" role="status">
          网关转发目标 {missingTargets.join('、')}。
          {truncated ? '结果已截断，当前查询未包含对应实例日志。' : '查询结果中暂无对应实例日志。'}
        </p>
      ) : null}
      {roots.some((node) => node.missingParent) ? (
        <p className="small text-secondary mb-2" role="status">
          部分调用缺少父节点，已单独显示。
        </p>
      ) : null}
      <CallDiagram
        traceId={traceId}
        range={range}
        roots={roots}
        durationFilter={durationFilter}
        selectedId={highlightedId}
        onSelect={select}
        onHighlight={setHighlightedId}
        expanded={expanded}
        toggleExpanded={() => setExpanded((current) => !current)}
      />
      {selected && selection ? (
        <CallDetailDialog
          key={selected.id}
          traceId={traceId}
          range={range}
          node={selected}
          number={selection.number}
          onClose={() => setSelection(undefined)}
        />
      ) : null}
    </div>
  );
}

const ZOOM_STEP = 1.25;

function CallDiagram({
  traceId,
  range,
  roots,
  durationFilter,
  selectedId,
  onSelect,
  onHighlight,
  expanded,
  toggleExpanded,
}: {
  traceId: string;
  range?: TraceLogScope;
  roots: TraceCallNode[];
  durationFilter?: DurationFilter;
  selectedId?: string;
  onSelect: (id: string, number: number) => void;
  onHighlight: (id: string) => void;
  expanded: boolean;
  toggleExpanded: () => void;
}) {
  const pattern = useId();
  const filterButton = useRef<HTMLButtonElement>(null);
  const flowchart = useRef<SVGSVGElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [excludedMethods, setExcludedMethods] = useState<ReadonlySet<string>>(() => new Set());
  const [openCalls, setOpenCalls] = useState<{ visualId: string; initialCallId?: string }>();
  const minimumMs = Number(durationFilter?.value || 0);
  const view = useMemo(
    () => buildTraceCallView(roots, excludedMethods, minimumMs),
    [roots, excludedMethods, minimumMs],
  );
  const graph = useMemo(() => buildUniqueTraceCallGraph(view), [view]);
  const calls = openCalls ? graph.callsByNode.get(openCalls.visualId) : undefined;
  const first = graph.nodes[0];
  const controls = useTraceDiagramCamera(
    graph,
    first && { x: first.x + first.width / 2, y: first.y + first.height / 2 },
  );
  const playback = useTraceStepPlayback(graph.steps, (step) => centerOnNode(step.visualId, true));
  const { activeStep } = playback;
  const playbackPaused = Boolean(activeStep && !playback.playing);
  const { x, y, zoom } = controls.camera;

  useLayoutEffect(() => {
    const diagram = flowchart.current;
    if (playbackPaused) diagram?.pauseAnimations?.();
    else diagram?.unpauseAnimations?.();
  }, [playbackPaused]);

  function closeFilter() {
    setFilterOpen(false);
    filterButton.current?.focus({ preventScroll: true });
  }

  function centerOnNode(id: string, preserveZoom = false) {
    const position = graph.nodes.find(({ node }) => node.id === id);
    if (!position) return false;
    controls.centerOn(position.x + position.width / 2, position.y + position.height / 2, {
      behavior: 'smooth',
      preserveZoom,
    });
    return true;
  }

  function locateMethod(id: string) {
    playback.reset();
    setFilterOpen(false);
    const visualId = graph.nodeByCall.get(id) ?? id;
    if (centerOnNode(visualId)) {
      onHighlight(visualId);
      controls.viewport.current?.focus({ preventScroll: true });
    }
  }

  const selectDisplayed = useCallback(
    (id: string, number: number) => {
      playback.pause();
      const calls = graph.callsByNode.get(id);
      if (calls && calls.length > 1) {
        const [firstCall] = calls;
        const currentCallId = activeStep?.visualId === id ? activeStep.node.id : undefined;
        setOpenCalls({
          visualId: id,
          initialCallId:
            currentCallId ?? (firstCall.row.parsed.methodName ? firstCall.id : undefined),
        });
        onHighlight(id);
      } else {
        onSelect(id, number);
      }
    },
    [graph.callsByNode, activeStep, playback.pause, onHighlight, onSelect],
  );

  return (
    <section
      className={styles.diagram}
      aria-label="调用树图"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && openCalls) event.stopPropagation();
        if (event.key === 'Escape' && filterOpen) {
          event.stopPropagation();
          closeFilter();
        }
      }}
    >
      <div className={styles.tools} role="group" aria-label="调用图工具">
        <button
          type="button"
          aria-label="缩小"
          disabled={zoom <= MIN_TRACE_ZOOM}
          onClick={() => controls.zoomFromCenter(zoom / ZOOM_STEP)}
        >
          −
        </button>
        <output aria-label="缩放比例">{Math.round(zoom * 100)}%</output>
        <button
          type="button"
          aria-label="放大"
          disabled={zoom >= MAX_TRACE_ZOOM}
          onClick={() => controls.zoomFromCenter(Math.max(MIN_TRACE_ZOOM, zoom * ZOOM_STEP))}
        >
          +
        </button>
        <button type="button" onClick={controls.fit}>
          适应窗口
        </button>
        <button type="button" onClick={() => controls.zoomFromCenter(1)}>
          实际大小
        </button>
        {durationFilter && <TraceDurationFilter {...durationFilter} />}
        {view.methods.length ? (
          <button
            type="button"
            ref={filterButton}
            aria-expanded={filterOpen}
            aria-controls={pattern + '-filters'}
            onClick={() => setFilterOpen((open) => !open)}
          >
            过滤方法{excludedMethods.size ? `（${excludedMethods.size}）` : ''}
          </button>
        ) : null}
        <button
          type="button"
          className={styles.expandCanvas}
          aria-pressed={expanded}
          onClick={toggleExpanded}
        >
          {expanded ? '退出全屏' : '全屏画布'}
        </button>
      </div>
      {!graph.nodes.length && (
        <p className="text-center my-2" role="status">
          没有符合筛选条件的调用
        </p>
      )}
      <TraceStepPlayback playback={playback} />
      <div className={`${canvasStyles.stage} ${styles.stage}`}>
        <div
          ref={controls.viewport}
          className={styles.viewport}
          tabIndex={0}
          aria-label="流程图视图"
          onPointerDown={controls.pointerDown}
          onPointerMove={controls.pointerMove}
          onPointerUp={controls.pointerEnd}
          onPointerCancel={controls.pointerEnd}
          onLostPointerCapture={(event) => {
            if (event.target === event.currentTarget) controls.pointerEnd(event);
          }}
          onPointerLeave={(event) => {
            if (!controls.dragging.current) controls.pointerEnd(event);
          }}
          onClickCapture={(event) => {
            if (event.detail > 0 && controls.suppressClick.current) event.stopPropagation();
          }}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            const steps = {
              ArrowLeft: [36, 0],
              ArrowRight: [-36, 0],
              ArrowUp: [0, 36],
              ArrowDown: [0, -36],
            };
            const step = steps[event.key as keyof typeof steps];
            if (!step) return;
            event.preventDefault();
            controls.panBy(step[0], step[1]);
          }}
        >
          <svg
            ref={flowchart}
            className={styles.flowchart}
            aria-label="服务与方法调用关系"
            width="100%"
            height="100%"
          >
            <defs>
              <pattern
                id={pattern}
                width="20"
                height="20"
                patternUnits="userSpaceOnUse"
                patternTransform={`translate(${x} ${y}) scale(${zoom})`}
              >
                <circle className={styles.gridDot} cx="1" cy="1" r=".85" />
              </pattern>
            </defs>
            {zoom >= MIN_TRACE_ZOOM && (
              <rect width="100%" height="100%" fill={`url(#${pattern})`} />
            )}
            <g data-trace-world="" transform={`translate(${x} ${y}) scale(${zoom})`}>
              <FlowContent
                graph={graph}
                selectedId={selectedId}
                onSelect={selectDisplayed}
                activeStep={activeStep}
                nodeStates={playback.nodeStates}
                edgeStates={playback.edgeStates}
                playbackPaused={playbackPaused}
              />
            </g>
          </svg>
        </div>
        {filterOpen ? (
          <TraceMethodFilter
            id={pattern + '-filters'}
            methods={view.methods}
            excluded={excludedMethods}
            onToggle={(name) =>
              setExcludedMethods((current) => {
                const next = new Set(current);
                if (!next.delete(name)) next.add(name);
                return next;
              })
            }
            onClear={() => setExcludedMethods(new Set())}
            onLocate={locateMethod}
            onClose={closeFilter}
          />
        ) : null}
      </div>
      {openCalls && calls?.length ? (
        <RepeatedTraceCallsDialog
          key={openCalls.visualId}
          traceId={traceId}
          range={range}
          titleText={traceNodeTitle(calls[0])}
          calls={calls}
          numbers={view.numbers}
          initialCallId={openCalls.initialCallId}
          onClose={() => setOpenCalls(undefined)}
        />
      ) : null}
    </section>
  );
}
const FlowContent = memo(function FlowContent({
  graph,
  selectedId,
  onSelect,
  activeStep,
  nodeStates,
  edgeStates,
  playbackPaused,
}: {
  graph: TraceGraph;
  selectedId?: string;
  onSelect: (id: string, number: number) => void;
  activeStep?: TracePlaybackStep;
  nodeStates: ReadonlyMap<string, TracePlaybackStatus>;
  edgeStates: ReadonlyMap<string, TracePlaybackStatus>;
  playbackPaused: boolean;
}) {
  const [chosen, setChosen] = useState<{ id: string; parentId: string }>();
  const [pointedAt, setPointedAt] = useState<string>();
  const localEdges = useMemo(() => graph.edges.filter(({ kind }) => kind === 'inside'), [graph]);
  const activeEdge = activeStep
    ? undefined
    : (localEdges.find(({ id }) => id === pointedAt) ??
      localEdges.find(({ id, parentId }) => id === chosen?.id && parentId === chosen.parentId));
  const counts = useMemo(
    () =>
      new Map(
        [...graph.callsByNode]
          .filter(([, calls]) => calls.length > 1)
          .map(([id, calls]) => [id, summarizeRepeatedCalls(calls)] as const),
      ),
    [graph],
  );
  const selectNode = useCallback(
    (id: string, number: number) => {
      setChosen(undefined);
      onSelect(id, number);
    },
    [onSelect],
  );
  const toggleEdge = useCallback((id: string, parentId: string) => {
    setChosen((current) =>
      current?.id === id && current.parentId === parentId ? undefined : { id, parentId },
    );
  }, []);
  return (
    <>
      {graph.groups.map(({ id, label, x, y, width, height }, index) => (
        <g key={id} className={nodeStyles.area} data-service-area={id} data-area-tone={index % 6}>
          <path
            aria-hidden="true"
            className={nodeStyles.region}
            d={serviceAreaPath(x, y, width, height)}
          />
          <svg aria-hidden="true" x={x + 16} y={y} width={width - 32} height="28" overflow="hidden">
            <text className={nodeStyles.regionTitle} y="21">
              {label}
            </text>
          </svg>
        </g>
      ))}
      {localEdges.map((edge) => (
        <TraceMethodEdge
          key={edge.id}
          edge={edge}
          label={`#${graph.numbers.get(edge.parentId)} → #${graph.numbers.get(edge.targetId ?? edge.id)}`}
          active={(activeStep?.edgeId ?? activeEdge?.id) === edge.id}
          playbackState={activeStep ? (edgeStates.get(edge.id) ?? 'pending') : undefined}
          pressed={chosen?.id === edge.id && chosen.parentId === edge.parentId}
          adjacent={
            !activeEdge &&
            !activeStep &&
            (selectedId === (edge.targetId ?? edge.id) || selectedId === edge.parentId)
          }
          onPoint={setPointedAt}
          onToggle={toggleEdge}
        />
      ))}
      {graph.nodes.map(({ node, x, y, width, height, groupId }) => (
        <FlowNode
          key={node.id}
          node={node}
          transform={`translate(${x} ${y})`}
          width={width}
          height={height}
          groupId={groupId}
          number={graph.numbers.get(node.id)!}
          repeatedGroup={counts.get(node.id)}
          playbackState={activeStep ? (nodeStates.get(node.id) ?? 'pending') : undefined}
          playbackPaused={playbackPaused}
          selected={!activeEdge && node.id === (activeStep?.visualId ?? selectedId)}
          linked={
            (activeEdge?.targetId ?? activeEdge?.id) === node.id || activeEdge?.parentId === node.id
          }
          onSelect={selectNode}
        />
      ))}
      {graph.edges.map(
        (edge) =>
          edge.kind !== 'inside' && (
            <TraceFlowEdge
              key={edge.id}
              edge={edge}
              selectedId={selectedId}
              playbackState={activeStep ? (edgeStates.get(edge.id) ?? 'pending') : undefined}
            />
          ),
      )}
    </>
  );
});

function serviceAreaPath(x: number, y: number, width: number, height: number) {
  const right = x + width;
  const bottom = y + height;
  return [
    `M ${x + 26} ${y} H ${right - 38}`,
    `Q ${right} ${y} ${right} ${y + 30} V ${bottom - 21}`,
    `Q ${right} ${bottom} ${right - 29} ${bottom} H ${x + 40}`,
    `Q ${x} ${bottom} ${x} ${bottom - 31} V ${y + 25}`,
    `Q ${x} ${y} ${x + 26} ${y} Z`,
  ].join(' ');
}

function CallDetailDialog({
  traceId,
  range,
  node,
  number,
  onClose,
}: {
  traceId: string;
  range?: TraceLogScope;
  node: TraceCallNode;
  number: number;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const context = useId();
  const { entry, parsed, timestampNs } = node.row;
  const { fields, methodName, queueEvent } = parsed;
  const kindLabel = {
    method: '方法详情',
    rpc: 'RPC 调用详情',
    enqueue: '入队详情',
    worker: 'Worker 执行详情',
    gateway: '网关调用详情',
    service: '服务调用详情',
  }[traceNodeKind(node)];
  const headline =
    methodName ?? queueEvent?.name ?? formatTraceRequest(fields) ?? parsed.context ?? '调用记录';
  const outcome = traceCallStatus(parsed, entry.level);
  const status =
    typeof fields?.status === 'number'
      ? `HTTP ${fields.status}`
      : methodName || queueEvent || fields?.outcome
        ? methodOutcomeLabels[outcome]
        : entry.level;
  const relatedLogs = node.logs.filter((log) => log !== entry);
  const facts = [
    { label: '服务', value: entry.service },
    { label: '实例', value: entry.instanceAddress ?? entry.instance },
    { label: '队列', value: queueEvent?.queue },
    { label: '任务 ID', value: queueEvent?.jobId },
    { label: '尝试次数', value: queueEvent?.attempt },
    {
      label: '耗时',
      value: typeof fields?.durationMs === 'number' ? `${fields.durationMs} ms` : '',
    },
    {
      label: node.row.hasStartTime ? '开始时间' : '记录时间',
      value: formatTraceLogTime(timestampNs),
    },
  ].filter(({ value }) => value);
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
      className={styles.dialog}
      aria-labelledby={`${context} ${title}`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header className={styles.dialogHeader}>
        <div className={styles.dialogHeading}>
          <div className={styles.dialogIdentity}>
            <span id={context}>{kindLabel}</span>
            <span className={styles.dialogNumber}>#{number}</span>
          </div>
          <h3 id={title}>{headline}</h3>
        </div>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={close}>
          关闭
        </button>
      </header>
      <div className={styles.dialogBody}>
        <dl className={styles.dialogFacts}>
          {status ? (
            <div>
              <dt>状态</dt>
              <dd>
                <span className={styles.dialogStatus} data-state={outcome}>
                  {status}
                </span>
              </dd>
            </div>
          ) : null}
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <TraceLogContent traceId={traceId} entryId={entry.entryId} range={range} />
        {relatedLogs.length ? (
          <details className={styles.relatedLogs}>
            <summary>
              关联日志 <span>{relatedLogs.length}</span>
            </summary>
            <ul>
              {relatedLogs.map((log) => (
                <li key={log.entryId}>
                  <p className={styles.preview}>{summarizeTraceLog(log.message)}</p>
                  <TraceLogDetails traceId={traceId} entryId={log.entryId} range={range} />
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </dialog>
  );
}
function findCall(nodes: TraceCallNode[], id: string): TraceCallNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = findCall(node.children, id);
    if (child) return child;
  }
}

function shortenLabel(value: string, units: number): string {
  let remaining = units;
  let label = '';
  for (const character of value) {
    remaining -= character.charCodeAt(0) > 127 ? 2 : 1;
    if (remaining < 0) return label + '…';
    label += character;
  }
  return label;
}

const FlowNode = memo(function FlowNode({
  node,
  transform,
  width,
  height,
  groupId,
  number,
  repeatedGroup,
  playbackState,
  playbackPaused,
  selected,
  linked,
  onSelect,
}: {
  node: TraceCallNode;
  transform: string;
  width: number;
  height: number;
  groupId?: string;
  number: number;
  repeatedGroup?: RepeatedCallSummary;
  playbackState?: PlaybackNodeStatus;
  playbackPaused: boolean;
  selected: boolean;
  linked: boolean;
  onSelect: (id: string, number: number) => void;
}) {
  const { entry, parsed, timestampNs } = node.row;
  const summary = summarizeTraceLog(entry.message);
  const { fields, methodName, queueEvent } = parsed;
  const formattedRequest = formatTraceRequest(fields);
  const request = methodName ?? formattedRequest ?? summary;
  const status = repeatedGroup ? repeatedGroup.httpStatus : fields?.status;
  const duration = typeof fields?.durationMs === 'number' ? fields.durationMs + ' ms' : '';
  const address = entry.instanceAddress ?? (entry.instance || '—');
  const level = entry.level ?? '—';
  const recordedStatus = repeatedGroup
    ? repeatedGroup.failed
      ? 'failed'
      : repeatedGroup.allSucceeded
        ? 'succeeded'
        : 'neutral'
    : traceCallStatus(parsed, entry.level);
  const executionStatus =
    playbackState === 'pending' || playbackState === 'running'
      ? 'neutral'
      : (playbackState ?? recordedStatus);
  const playbackLabel = playbackState ? playbackStatusLabels[playbackState] : undefined;
  const repeatLabel = repeatedGroup && `${repeatedGroup.count} 次${queueEvent ? '执行' : '调用'}`;
  const failedLabel =
    repeatedGroup && repeatedGroup.failed > 0 ? `${repeatedGroup.failed} 次失败` : '';
  const badge =
    playbackLabel ??
    (methodName || queueEvent
      ? methodOutcomeLabels[executionStatus]
      : failedLabel ||
        (typeof status === 'number'
          ? `HTTP ${status}`
          : repeatedGroup
            ? '按次查看'
            : shortenLabel(level, 7)));
  const kind = traceNodeKind(node);
  const kindLabel = {
    method: '方法',
    rpc: 'RPC',
    enqueue: '入队',
    worker: 'Worker',
    gateway: '网关',
    service: '服务',
  }[kind];
  const numberLabel = `#${number}`;
  const sequence = repeatedGroup ? `${numberLabel} 起` : numberLabel;
  const sequenceWidth = 8 + sequence.length * 7;
  const title = repeatedGroup
    ? [traceNodeTitle(node), repeatLabel, failedLabel].filter(Boolean).join(' · ')
    : ['调用 ' + numberLabel, kindLabel, entry.service, address, summary, methodName ? '' : badge]
        .filter(Boolean)
        .join(' · ');
  const compact = Boolean(groupId);
  const action = kind === 'method' || kind === 'rpc' || !!queueEvent;
  const cornerRadius = compact ? (kind === 'rpc' ? 18 : action ? 8 : 9) : 4;
  const nameBoundary = methodName?.lastIndexOf('.') ?? -1;
  const actionName =
    queueEvent?.name ?? methodName?.slice(nameBoundary + 1) ?? fields?.targetService ?? request;
  const actionIcon = queueEvent ? queuePhaseLabels[queueEvent.phase] : kind === 'rpc' ? 'RPC' : 'ƒ';
  const actionContext =
    queueEvent?.queue ??
    (kind === 'rpc' ? request : methodName?.slice(0, Math.max(0, nameBoundary)));
  const queueJob = queueEvent?.jobId && `ID ${queueEvent.jobId}`;
  const queueAttempt = queueEvent?.attempt && `第 ${queueEvent.attempt} 次`;
  const httpVerb = formattedRequest ? fields?.method : undefined;
  const httpRoute = httpVerb ? request.slice(httpVerb.length + 1) : request;

  return (
    <g
      role="button"
      tabIndex={0}
      className={`${styles.node} ${nodeStyles.node}`}
      transform={transform}
      data-call-id={node.id}
      data-node-kind={kind}
      data-group-id={groupId}
      data-call-number={number}
      data-repeat-count={repeatedGroup?.count}
      aria-label={title}
      aria-haspopup="dialog"
      data-status={executionStatus}
      data-playback-state={playbackState}
      data-playback-paused={playbackPaused}
      data-selected={selected}
      data-edge-linked={linked}
      onClick={(event) => {
        event.currentTarget.focus();
        onSelect(node.id, number);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(node.id, number);
        }
      }}
    >
      <title>{title}</title>
      {compact && action ? (
        <>
          <rect
            className={`${styles.nodeBox} ${nodeStyles.actionBox}`}
            width={width}
            height={height}
            rx={cornerRadius}
          />
          <foreignObject x="12" y="8" width={width - 24} height={height - 16} aria-hidden="true">
            <div className={nodeStyles.actionContent}>
              <div className={nodeStyles.actionHeader}>
                <span className={nodeStyles.actionIcon}>{actionIcon}</span>
                <span className={nodeStyles.ellipsized}>{actionContext}</span>
                <span className={nodeStyles.sequence}>{sequence}</span>
              </div>
              <strong className={nodeStyles.actionTitle}>{actionName}</strong>
              <div className={nodeStyles.actionFooter}>
                <span className={nodeStyles.actionStatus}>
                  {playbackLabel ??
                    (repeatedGroup
                      ? failedLabel || '按次查看'
                      : methodOutcomeLabels[executionStatus])}
                </span>
                {queueEvent && (queueJob || queueAttempt) && (
                  <span className={`${nodeStyles.queueMeta} ${nodeStyles.ellipsized}`}>
                    {[queueJob, !repeatedGroup && queueAttempt].filter(Boolean).join(' · ')}
                  </span>
                )}
                {repeatedGroup ? (
                  <span className={nodeStyles.repeatCount}>{repeatLabel}</span>
                ) : (
                  <span className={nodeStyles.duration}>{duration}</span>
                )}
              </div>
            </div>
          </foreignObject>
        </>
      ) : compact ? (
        <>
          <rect
            className={`${styles.nodeBox} ${nodeStyles.serviceBox}`}
            width={width}
            height={height}
            rx={cornerRadius}
          />
          <foreignObject x="13" y="9" width={width - 26} height={height - 18} aria-hidden="true">
            <div className={nodeStyles.serviceContent}>
              <div className={nodeStyles.serviceHeader}>
                <strong className={nodeStyles.ellipsized}>{entry.service || kindLabel}</strong>
                <span className={nodeStyles.sequence}>{sequence}</span>
              </div>
              <div className={nodeStyles.serviceRoute}>
                {httpVerb ? <span className={nodeStyles.verb}>{httpVerb}</span> : null}
                <span className={nodeStyles.ellipsized}>{httpRoute}</span>
                <span className={nodeStyles.serviceStatus}>{badge}</span>
              </div>
              <div className={nodeStyles.serviceFooter}>
                <span className={nodeStyles.ellipsized}>{address}</span>
                <span className={repeatedGroup ? nodeStyles.repeatCount : nodeStyles.duration}>
                  {repeatLabel || duration}
                </span>
              </div>
            </div>
          </foreignObject>
        </>
      ) : (
        <>
          <rect className={styles.nodeBox} width={width} height={height} rx={cornerRadius} />
          <path
            className={styles.nodeHeader}
            d={`M 4 0.5 H ${width - 4} Q ${width - 0.5} 0.5 ${width - 0.5} 4 V 40 H .5 V 4 Q .5 .5 4 .5 Z`}
          />
          <path className={styles.nodeDivider} d={`M 0 40 H ${width} M 0 102 H ${width}`} />
          <text className={nodeStyles.sequence} x={width - 12} y="25" textAnchor="end">
            {sequence}
          </text>
          <text className={styles.nodeKind} x="12" y="25">
            {kindLabel}
          </text>
          <svg x="48" width={width - 60 - sequenceWidth} height="40" overflow="hidden">
            <text className={styles.nodeName} y="25">
              {shortenLabel(entry.service || '—', 18)}
            </text>
          </svg>
          <rect
            className={styles.statusBadge}
            x={width - 77}
            y="50"
            width="65"
            height="20"
            rx="4"
          />
          <text className={styles.statusLabel} x={width - 44.5} y="64" textAnchor="middle">
            {badge}
          </text>
          <svg x="12" y="46" width={width - 99} height="26" overflow="hidden">
            <text className={styles.nodeRoute} y="18">
              {shortenLabel(request, Math.floor((width - 99) / 7.25))}
            </text>
          </svg>
          <text className={styles.instanceLabel} x="12" y="88">
            实例
          </text>
          <text className={styles.nodeAddress} x="48" y="88">
            {shortenLabel(address, 30)}
          </text>
          <text className={styles.nodeTime} x="12" y="123">
            {formatTraceLogTime(timestampNs)}
          </text>
          {typeof status === 'number' && entry.level && (
            <text className={styles.level} x="173" y="123">
              {shortenLabel(level, 7)}
            </text>
          )}
          <text className={styles.metrics} x={width - 12} y="123" textAnchor="end">
            {repeatLabel || shortenLabel(duration, 9)}
          </text>
        </>
      )}
      {playbackState === 'running' ? (
        <RunningNodeMeteors width={width} height={height} radius={cornerRadius} />
      ) : null}
    </g>
  );
});

const METEOR_TRAIL = [
  { offset: 40, color: 'rgb(255 122 182 / 12%)', width: 1 },
  { offset: 33, color: 'rgb(255 122 182 / 32%)', width: 1.6 },
  { offset: 26, color: 'rgb(223 128 221 / 58%)', width: 2.2 },
  { offset: 19, color: 'rgb(169 139 255 / 75%)', width: 2.8 },
  { offset: 12, color: 'rgb(117 184 246 / 90%)', width: 3.4 },
  { offset: 5, color: '#4fd1e8', width: 4 },
] as const;

function RunningNodeMeteors({
  width,
  height,
  radius,
}: {
  width: number;
  height: number;
  radius: number;
}) {
  const corner = radius - radius / Math.SQRT2;
  const right = width - corner;
  const bottom = height - corner;
  const arc = `A ${radius} ${radius} 0 0 1`;
  // 每段在相邻两角的圆弧中点交接，与节点矩形共用半径。
  const tracks = [
    `M ${corner} ${corner} ${arc} ${radius} 0 H ${width - radius} ${arc} ${right} ${corner}`,
    `M ${right} ${corner} ${arc} ${width} ${radius} V ${height - radius} ${arc} ${right} ${bottom}`,
    `M ${right} ${bottom} ${arc} ${width - radius} ${height} H ${radius} ${arc} ${corner} ${bottom}`,
    `M ${corner} ${bottom} ${arc} 0 ${height - radius} V ${radius} ${arc} ${corner} ${corner}`,
  ];

  return (
    <g aria-hidden="true" data-running-outline="" className={nodeStyles.runningMeteors}>
      {tracks.map((path) => (
        <g key={path} className={nodeStyles.meteorTrack}>
          {METEOR_TRAIL.map(({ offset, color, width: strokeWidth }) => (
            <path
              key={offset}
              d={path}
              pathLength="100"
              className={nodeStyles.meteorTail}
              stroke={color}
              strokeWidth={strokeWidth}
              style={{ '--meteor-offset': `${offset}px` } as CSSProperties}
            />
          ))}
          <path
            d={path}
            pathLength="100"
            className={nodeStyles.meteorStar}
            data-running-meteor=""
          />
        </g>
      ))}
    </g>
  );
}
