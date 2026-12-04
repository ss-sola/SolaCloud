import type { TraceLogEntry } from '../api/traceLogApi';
import { prepareCallConnectors } from './apiCallConnector';

const sdkPrefix = /^\[[^\]]+\]\s+[A-Z]+\s+(?:\[traceId=[^\]]+\]\s+)?\[([^\]]+)\]\s*/;

interface TraceLogSection {
  state: 'captured' | 'truncated' | 'omitted' | 'empty' | 'skipped';
  value?: unknown;
}

interface TraceLogFields {
  parentSpanId?: string;
  callSpanId?: string;
  spanId?: string;
  route?: string;
  httpDetails?: Record<string, TraceLogSection>;
  methodDetails?: Record<string, TraceLogSection>;
  kind?: string;
  name?: string;
  phase?: string;
  queue?: string;
  jobId?: string;
  attempt?: number;
  outcome?: 'succeeded' | 'failed';
  traceMethodRpc?: boolean;
  method?: string;
  path?: string;
  routePath?: string;
  url?: string;
  status?: number;
  priority?: string;
  startedAtMs?: number;
  durationMs?: number;
  service?: string;
  target?: string;
  instance?: string;
  upstreamAddress?: string;
}

export function parseLog(message: string) {
  const [firstLine, nextLine] = message.trimStart().split(/\r?\n/, 2);
  const prefix = sdkPrefix.exec(firstLine);
  const content = prefix ? firstLine.slice(prefix[0].length) : firstLine;
  let fields: TraceLogFields | undefined;
  if (content.startsWith('{')) {
    try {
      fields = JSON.parse(content) as TraceLogFields;
    } catch {
      // Old or multiline entries still have a readable first line.
    }
  }
  const spanId = /\[traceId=[a-f\d]{32} spanId=([a-f\d]{16})\]/i.exec(prefix?.[0] ?? '')?.[1];
  const context = prefix?.[1];
  const methodName =
    context === 'TraceMethod' && fields?.kind === 'method' && typeof fields.name === 'string'
      ? fields.name
      : undefined;
  const queueEvent =
    context === 'BullMQTrace' &&
    fields?.kind === 'queue' &&
    (fields.phase === 'enqueue' || fields.phase === 'process') &&
    typeof fields.name === 'string' &&
    fields.name.length > 0 &&
    typeof fields.queue === 'string' &&
    fields.queue.length > 0
      ? {
          phase: fields.phase,
          name: fields.name,
          queue: fields.queue,
          jobId: typeof fields.jobId === 'string' && fields.jobId ? fields.jobId : undefined,
          attempt:
            typeof fields.attempt === 'number' &&
            Number.isSafeInteger(fields.attempt) &&
            fields.attempt > 0
              ? fields.attempt
              : undefined,
        }
      : undefined;
  return { content, context, nextLine, fields, spanId, methodName, queueEvent };
}

export const methodOutcomeLabels = { succeeded: '成功', failed: '失败', neutral: '未知' } as const;
export const queuePhaseLabels = { enqueue: '入队', process: 'Worker' } as const;

export function traceCallStatus(
  { context, fields, methodName, queueEvent }: ReturnType<typeof parseLog>,
  level: TraceLogEntry['level'],
) {
  if (methodName || queueEvent || context === 'RemoteClientBase') {
    if (fields?.outcome === 'succeeded' || fields?.outcome === 'failed') return fields.outcome;
  }
  if (methodName) return 'neutral';
  if (queueEvent) return level === 'ERROR' ? 'failed' : 'neutral';
  const status = fields?.status ?? 0;
  if (status >= 400 || level === 'ERROR') return 'failed';
  return status >= 200 && status < 300 ? 'succeeded' : 'neutral';
}

export function formatTraceRequest(fields?: TraceLogFields): string | undefined {
  const path = fields?.routePath ?? fields?.path ?? fields?.route ?? fields?.url;
  if (typeof fields?.method === 'string' && typeof path === 'string') {
    return fields.method + ' ' + path.split('?')[0];
  }
}

export function summarizeTraceLog(message: string) {
  const parsed = parseLog(message);
  const { content, nextLine, fields, context, methodName, queueEvent } = parsed;
  if (queueEvent) {
    return [
      queuePhaseLabels[queueEvent.phase] + ' ' + queueEvent.name,
      '队列 ' + queueEvent.queue,
      queueEvent.jobId && '任务 ' + queueEvent.jobId,
      queueEvent.attempt && '第 ' + queueEvent.attempt + ' 次执行',
      methodOutcomeLabels[traceCallStatus(parsed, null)],
      typeof fields?.durationMs === 'number' ? fields.durationMs + ' ms' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (methodName) {
    const result = methodOutcomeLabels[traceCallStatus(parsed, null)];
    const duration = typeof fields?.durationMs === 'number' ? `${fields.durationMs} ms` : '';
    return [methodName, result, duration].filter(Boolean).join(' · ');
  }
  const request = formatTraceRequest(fields);
  if (request && fields) {
    const parts = [request];
    if (typeof fields.status === 'number') parts.push('HTTP ' + fields.status);
    if (typeof fields.durationMs === 'number') parts.push(fields.durationMs + ' ms');
    if (context === 'GlobalExceptionFilter' && nextLine?.trim()) parts.push(nextLine.trim());
    return parts.join(' · ');
  }
  return content || nextLine?.trim() || '—';
}

export function orderTraceLogEntries(entries: TraceLogEntry[]) {
  const timeline = entries
    .map((entry) => {
      const parsed = parseLog(entry.message);
      const { context, fields, methodName, queueEvent } = parsed;
      const gatewayCall = entry.service === 'gateway-service' && context === 'GatewayProxyService';
      const startedAtMs = fields?.startedAtMs;
      const hasStartTime =
        (gatewayCall ||
          context === 'SystemRequestLog' ||
          context === 'ServiceRequestLog' ||
          context === 'RemoteClientBase' ||
          context === 'HttpAccess' ||
          !!methodName ||
          !!queueEvent) &&
        typeof startedAtMs === 'number' &&
        Number.isSafeInteger(startedAtMs) &&
        startedAtMs > 0 &&
        startedAtMs <= 8_640_000_000_000_000;
      const timestampNs = hasStartTime ? String(startedAtMs) + '000000' : entry.timestampNs;
      return { entry, parsed, gatewayCall, hasStartTime, timestampNs, order: BigInt(timestampNs) };
    })
    .sort((left, right) => (left.order < right.order ? -1 : left.order > right.order ? 1 : 0));

  // The first gateway proxy entry is the ingress. Keep it ahead of its downstream
  // events even for old logs and second-resolution exceptions.
  const ingress = timeline.findIndex((row) => row.gatewayCall);
  if (ingress > 0) timeline.unshift(timeline.splice(ingress, 1)[0]);
  return timeline;
}

export function listUncollectedTargets(entries: TraceLogEntry[]): string[] {
  const collected = new Set(entries.map((entry) => entry.instance));
  const addresses = new Set(
    entries
      .filter((entry) => entry.instanceAddress)
      .map((entry) => entry.service + '/' + entry.instanceAddress?.toLowerCase()),
  );
  const missing = new Set<string>();
  for (const entry of entries) {
    if (entry.service !== 'gateway-service') continue;
    const { context, fields } = parseLog(entry.message);
    const instance = fields?.instance;
    if (context !== 'GatewayProxyService') continue;
    const service = fields?.service;
    const upstreamAddress = fields?.upstreamAddress;
    if (instance && collected.has(instance)) continue;
    if (typeof upstreamAddress === 'string' && upstreamAddress) {
      if (!addresses.has(service + '/' + upstreamAddress.toLowerCase()))
        missing.add(upstreamAddress);
      continue;
    }
    if (typeof instance !== 'string') continue;
    const prefix = service + '-';
    const address =
      service && instance.startsWith(prefix)
        ? /^(.+)-(\d+)$/.exec(instance.slice(prefix.length))
        : null;
    if (!address) {
      missing.add(instance);
      continue;
    }
    const [, host, port] = address;
    missing.add(
      (host.includes(':') && !host.startsWith('[') ? '[' + host + ']' : host) + ':' + port,
    );
  }
  return [...missing];
}

type OrderedTraceLog = ReturnType<typeof orderTraceLogEntries>[number];

export interface TraceCallNode {
  id: string;
  row: OrderedTraceLog;
  logs: TraceLogEntry[];
  children: TraceCallNode[];
  missingParent?: boolean;
  viaHidden?: number;
  viaHiddenFailed?: boolean;
  viewGroupId?: string;
}

function spanKey(value: string | undefined): string | undefined {
  return typeof value === 'string' && /^[a-f0-9]{16}$/i.test(value)
    ? value.toLowerCase()
    : undefined;
}

export function buildTraceCallTree(entries: TraceLogEntry[]): TraceCallNode[] {
  const byId = new Map<string, TraceCallNode>();
  const parentIds = new Map<string, string>();
  const aliases = new Map<string, string>();
  const primary = new Map<string, number>();

  for (const row of orderTraceLogEntries(entries)) {
    const { context, fields, spanId, methodName, queueEvent } = row.parsed;
    const inbound = spanKey(spanId);
    const remote = context === 'RemoteClientBase' ? spanKey(fields?.spanId) : undefined;
    const id = remote ?? inbound ?? row.entry.entryId;
    const node = byId.get(id) ?? { id, row, logs: [], children: [] };
    byId.set(id, node);
    node.logs.push(row.entry);

    const gateway = context === 'GatewayProxyService';
    const completion =
      context === 'SystemRequestLog' || context === 'ServiceRequestLog' || context === 'HttpAccess';
    const remoteCompletion =
      remote && (typeof fields?.durationMs === 'number' || typeof fields?.status === 'number');
    const rank = gateway || completion || methodName || queueEvent ? 3 : remoteCompletion ? 2 : 1;
    if (rank > (primary.get(id) ?? 0)) {
      primary.set(id, rank);
      node.row = row;
    }
    const explicitParent = spanKey(fields?.parentSpanId);
    const parentId = remote
      ? (explicitParent ?? inbound)
      : gateway || completion || methodName || queueEvent
        ? explicitParent
        : undefined;
    if (parentId && parentId !== id) parentIds.set(id, parentId);
    const callSpan = gateway && spanKey(fields?.callSpanId);
    if (callSpan && callSpan !== id) aliases.set(callSpan, id);
  }

  const roots: TraceCallNode[] = [];
  const parents = new Map<string, string>();
  const gateways = [...byId.values()].filter(({ row }) => row.gatewayCall);
  for (const node of byId.values()) {
    const parentId = parentIds.get(node.id);
    let parent = parentId ? byId.get(aliases.get(parentId) ?? parentId) : undefined;

    // Old gateway records lack span linkage. Only attach a uniquely matching target.
    if (
      !parent &&
      !parentId &&
      !node.row.parsed.methodName &&
      !node.row.parsed.queueEvent &&
      node.row.entry.service !== 'gateway-service'
    ) {
      const entry = node.row.entry;
      const matches = gateways.filter(({ row }) => {
        const { fields } = row.parsed;
        return (
          !fields?.callSpanId &&
          fields?.service === entry.service &&
          (fields?.instance === entry.instance ||
            (!!entry.instanceAddress && fields?.upstreamAddress === entry.instanceAddress))
        );
      });
      if (matches.length === 1) parent = matches[0];
    }

    let ancestor = parent?.id;
    while (ancestor && ancestor !== node.id) ancestor = parents.get(ancestor);
    if (!parent || ancestor === node.id) {
      if (parentId || node.row.parsed.methodName) node.missingParent = true;
      roots.push(node);
      continue;
    }
    parents.set(node.id, parent.id);
    parent.children.push(node);
  }
  return roots;
}

export const TRACE_NODE_SIZE = { width: 280, height: 136 } as const;

type TracePort = { x: number; y: number };

function tracePortOffset(width: number, index: number, count: number) {
  const span = Math.min((count - 1) * 22, width - 30);
  return count === 1 ? 0 : (index / (count - 1) - 0.5) * span;
}

export function traceNodeKind(node: TraceCallNode) {
  if (node.row.parsed.methodName) return 'method';
  if (node.row.parsed.queueEvent)
    return node.row.parsed.queueEvent.phase === 'enqueue' ? 'enqueue' : 'worker';
  if (node.row.parsed.context === 'RemoteClientBase') return 'rpc';
  return node.row.gatewayCall ? 'gateway' : 'service';
}

export function numberTraceCalls(roots: TraceCallNode[]): Map<string, number> {
  const ordered = roots.map((node) => ({ node, startedAt: node.row.order, depth: 0 }));
  for (const parent of ordered) {
    for (const child of parent.node.children) {
      // A clock-skewed child cannot precede the call that launched it.
      const startedAt = child.row.order < parent.startedAt ? parent.startedAt : child.row.order;
      ordered.push({ node: child, startedAt, depth: parent.depth + 1 });
    }
  }
  ordered.sort((left, right) => {
    if (left.startedAt !== right.startedAt) return left.startedAt < right.startedAt ? -1 : 1;
    return (
      left.depth - right.depth ||
      (left.node.id < right.node.id ? -1 : Number(left.node.id > right.node.id))
    );
  });
  return new Map(ordered.map(({ node }, index) => [node.id, index + 1]));
}

function isLocalTraceAction(group: TraceCallNode, node: TraceCallNode) {
  const kind = traceNodeKind(node);
  return (
    (kind === 'method' || kind === 'rpc' || kind === 'enqueue') &&
    node.row.entry.service === group.row.entry.service &&
    node.row.entry.instance === group.row.entry.instance
  );
}

/** Project the call tree for display while preserving original IDs and execution order. */
export function buildTraceCallView(roots: TraceCallNode[], excludedMethods: ReadonlySet<string>) {
  const visibleRoots: TraceCallNode[] = [];
  const numbers = numberTraceCalls(roots);
  const methods = new Map<string, { name: string; count: number; visibleId?: string }>();
  let grouped = false;
  let methodCount = 0;
  let visibleMethodCount = 0;
  const stack = roots
    .map((node) => ({
      node,
      group: node,
      destination: visibleRoots,
      viaHidden: 0,
      viaHiddenFailed: false,
      missingAncestor: false,
    }))
    .reverse();

  while (stack.length) {
    const { node, group, destination, viaHidden, viaHiddenFailed, missingAncestor } = stack.pop()!;
    const methodName = node.row.parsed.methodName;
    grouped ||=
      methodName !== undefined ||
      !!node.row.parsed.queueEvent ||
      node.row.parsed.fields?.traceMethodRpc === true;

    const hide = methodName !== undefined && excludedMethods.has(methodName);
    if (methodName !== undefined) {
      const method = methods.get(methodName) ?? { name: methodName, count: 0 };
      method.count++;
      methodCount++;
      if (!hide) {
        visibleMethodCount++;
        if (!method.visibleId || numbers.get(node.id)! < numbers.get(method.visibleId)!) {
          method.visibleId = node.id;
        }
      }
      methods.set(methodName, method);
    }
    const children = hide ? destination : [];
    if (!hide) {
      destination.push({
        ...node,
        children,
        viewGroupId: group.id,
        viaHidden: viaHidden || undefined,
        viaHiddenFailed: viaHiddenFailed || undefined,
        missingParent: node.missingParent || missingAncestor || undefined,
      });
    }

    for (let index = node.children.length - 1; index >= 0; index--) {
      const child = node.children[index];
      stack.push({
        node: child,
        group: isLocalTraceAction(group, child) ? group : child,
        destination: children,
        viaHidden: hide ? viaHidden + 1 : 0,
        viaHiddenFailed:
          hide &&
          (viaHiddenFailed || traceCallStatus(node.row.parsed, node.row.entry.level) === 'failed'),
        missingAncestor: hide && (missingAncestor || Boolean(node.missingParent)),
      });
    }
  }

  return {
    roots: visibleRoots,
    numbers,
    grouped,
    methods: [...methods.values()],
    methodCount,
    visibleMethodCount,
  };
}

interface TraceCallRelationship {
  sourceId: string;
  targetId: string;
  failed: boolean;
  highPriority: boolean;
  viaHidden?: number;
}

interface TraceCallStep {
  node: TraceCallNode;
  number: number;
  visualId: string;
  edgeId?: string;
}

function relationshipKey(sourceId: string, targetId: string) {
  return JSON.stringify([sourceId, targetId]);
}

function safeRpcTarget(target?: string) {
  if (typeof target !== 'string') return;
  const address = target.trim();
  try {
    const url = new URL(address);
    if (
      (url.protocol === 'http:' || url.protocol === 'https:') &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      return address;
  } catch {
    // An unresolved or malformed destination does not identify an RPC endpoint.
  }
}

function traceCallIdentity({ row }: TraceCallNode, parent?: TraceCallNode) {
  const { service } = row.entry;
  const { methodName, context, fields, queueEvent } = row.parsed;
  if (!service) return;
  if (methodName) return JSON.stringify(['method', service, methodName]);
  if (queueEvent) {
    const enqueuedJob = parent?.row.parsed.queueEvent;
    if (
      queueEvent.phase === 'process' &&
      queueEvent.jobId &&
      queueEvent.attempt &&
      parent &&
      parent.id === spanKey(fields?.parentSpanId) &&
      enqueuedJob?.phase === 'enqueue' &&
      enqueuedJob.queue === queueEvent.queue &&
      enqueuedJob.jobId === queueEvent.jobId &&
      enqueuedJob.name === queueEvent.name
    ) {
      return JSON.stringify(['worker', service, parent.id, queueEvent.queue, queueEvent.jobId]);
    }
    return;
  }

  const outbound = context === 'RemoteClientBase';
  if (!outbound && context !== 'SystemRequestLog' && context !== 'ServiceRequestLog') return;
  const verb = typeof fields?.method === 'string' ? fields.method.trim().toUpperCase() : '';
  const recordedRoute = fields?.routePath ?? fields?.route ?? fields?.path ?? fields?.url;
  const route = typeof recordedRoute === 'string' ? recordedRoute.split('?', 1)[0].trim() : '';
  if (!verb || !route) return;
  if (!outbound) return JSON.stringify(['http', service, verb, route]);

  const destination = typeof fields?.service === 'string' ? fields.service.trim() : '';
  if (destination) return JSON.stringify(['rpc', service, 'named', destination, verb, route]);
  const target = safeRpcTarget(fields?.target);
  if (target) return JSON.stringify(['rpc', service, 'address', target, verb, route]);
}

/** Keep one visual node per method or endpoint and preserve each numbered execution. */
export function buildUniqueTraceCallGraph(view: ReturnType<typeof buildTraceCallView>) {
  const ordered = [...view.roots];
  const callers = new Map<string, TraceCallNode>();
  for (const parent of ordered) {
    for (const child of parent.children) {
      ordered.push(child);
      callers.set(child.id, parent);
    }
  }
  ordered.sort((left, right) => view.numbers.get(left.id)! - view.numbers.get(right.id)!);

  const visualNodes = new Map<string, TraceCallNode>();
  const canonicalCalls = new Map<string, string>();
  const callsByNode = new Map<string, TraceCallNode[]>();
  const nodeByCall = new Map<string, string>();
  for (const node of ordered) {
    const identity = traceCallIdentity(node, callers.get(node.id));
    const id = (identity && canonicalCalls.get(identity)) || node.id;
    nodeByCall.set(node.id, id);
    const calls = callsByNode.get(id);
    if (calls) calls.push(node);
    else callsByNode.set(id, [node]);
    if (id === node.id) {
      if (identity) canonicalCalls.set(identity, id);
      visualNodes.set(id, { ...node, children: [] });
    }
  }

  for (const [id, calls] of callsByNode) {
    if (calls.length < 2) continue;
    const representative = visualNodes.get(id)!;
    if (!representative.row.parsed.methodName) continue;
    const failed = calls.some(
      ({ row }) => traceCallStatus(row.parsed, row.entry.level) === 'failed',
    );
    const allSucceeded = calls.every(
      ({ row }) => traceCallStatus(row.parsed, row.entry.level) === 'succeeded',
    );
    representative.row = {
      ...representative.row,
      parsed: {
        ...representative.row.parsed,
        fields: {
          ...representative.row.parsed.fields,
          outcome: failed ? 'failed' : allSucceeded ? 'succeeded' : undefined,
        },
      },
    };
  }

  for (const node of visualNodes.values()) {
    // Methods and outbound calls from a repeated HTTP invocation belong to its canonical area.
    if (node.viewGroupId) node.viewGroupId = nodeByCall.get(node.viewGroupId) ?? node.viewGroupId;
  }

  const roots: TraceCallNode[] = [];
  const relationships = new Map<string, TraceCallRelationship>();
  const relationByCall = new Map<string, string>();
  for (const node of ordered) {
    const targetId = nodeByCall.get(node.id)!;
    const parentCall = callers.get(node.id);
    if (parentCall === undefined) {
      if (targetId === node.id) roots.push(visualNodes.get(targetId)!);
      continue;
    }
    const sourceId = nodeByCall.get(parentCall.id)!;
    const key = relationshipKey(sourceId, targetId);
    const prior = relationships.get(key);
    const failed =
      Boolean(node.viaHiddenFailed) ||
      traceCallStatus(node.row.parsed, node.row.entry.level) === 'failed';
    const viaHidden = Math.min(prior ? (prior.viaHidden ?? 0) : Infinity, node.viaHidden ?? 0);
    relationships.set(key, {
      sourceId,
      targetId,
      failed: failed || (prior?.failed ?? false),
      highPriority: node.row.parsed.fields?.priority === 'high' || (prior?.highPriority ?? false),
      viaHidden: viaHidden || undefined,
    });
    relationByCall.set(node.id, key);
    // The first occurrence's caller precedes it in playback order. Using only this
    // incoming link for positioning prevents projected recursion from making a layout cycle.
    if (targetId === node.id) visualNodes.get(sourceId)!.children.push(visualNodes.get(targetId)!);
  }

  const base = layoutTraceCallTree(roots, {
    numbers: view.numbers,
    grouped: view.grouped || visualNodes.size < ordered.length,
  });
  const edgeIds = new Map<string, string>();
  const edges: TraceEdgePosition[] = base.edges.map((edge) => {
    const key = relationshipKey(edge.parentId, edge.id);
    const relation = relationships.get(key)!;
    edgeIds.set(key, edge.id);
    return {
      ...edge,
      targetId: relation.targetId,
      failed: relation.failed,
      highPriority: relation.highPriority,
      viaHidden: relation.viaHidden,
    };
  });
  const additional = [...relationships].filter(([key]) => !edgeIds.has(key));
  let width = base.width;
  if (additional.length) {
    const positions = new Map(base.nodes.map((position) => [position.node.id, position]));
    const route = prepareCallConnectors(positions, METHOD_NODE.width, METHOD_NODE.height);
    for (const [key, relation] of additional) {
      const source = positions.get(relation.sourceId)!;
      const target = positions.get(relation.targetId)!;
      const id = 'relationship:' + key;
      const edge = supplementalTraceEdge(
        id,
        source,
        target,
        relation,
        route(relation.sourceId, relation.targetId),
        base.width + 12,
      );
      edgeIds.set(key, id);
      edges.push(edge);
      width = Math.max(width, (edge.bounds?.right ?? 0) + 8);
    }
  }

  const steps = ordered.map((node): TraceCallStep => {
    const relation = relationByCall.get(node.id);
    return {
      node,
      number: view.numbers.get(node.id)!,
      visualId: nodeByCall.get(node.id)!,
      edgeId: relation === undefined ? undefined : edgeIds.get(relation),
    };
  });
  return { ...base, width, edges, callsByNode, nodeByCall, steps };
}

function supplementalTraceEdge(
  id: string,
  source: TraceNodePosition,
  target: TraceNodePosition,
  relation: TraceCallRelationship,
  routedPath: string,
  outsideX: number,
): TraceEdgePosition {
  const startY = source.y + source.height * 0.66;
  const endY = target.y + target.height * 0.34;
  // Keep the recorded edge even if dense cards leave no clear route inside the view.
  const path =
    routedPath ||
    `M ${source.x + source.width} ${startY} L ${outsideX} ${startY} L ${outsideX} ${endY} L ${target.x + target.width} ${endY}`;
  const coordinates = [...path.matchAll(/[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi)].map(
    ([number]) => Number(number),
  );
  const xs = coordinates.filter((_, index) => index % 2 === 0);
  const ys = coordinates.filter((_, index) => index % 2 === 1);
  return {
    id,
    parentId: relation.sourceId,
    targetId: relation.targetId,
    path,
    from: { x: xs[0], y: ys[0] },
    to: { x: xs.at(-1)!, y: ys.at(-1)! },
    depth: 0,
    failed: relation.failed,
    highPriority: relation.highPriority,
    kind: source.groupId === target.groupId ? 'inside' : 'between',
    viaHidden: relation.viaHidden,
    bounds: {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    },
  };
}

interface TraceNodePosition extends TracePort {
  node: TraceCallNode;
  width: number;
  height: number;
  groupId?: string;
}

interface TraceEdgePosition {
  id: string;
  parentId: string;
  targetId?: string;
  path: string;
  from: TracePort;
  to: TracePort;
  depth: number;
  failed: boolean;
  highPriority: boolean;
  kind?: 'inside' | 'between';
  gutterX?: number;
  viaHidden?: number;
  bounds?: { left: number; right: number; top: number; bottom: number };
}

interface TraceGroupPosition extends TracePort {
  id: string;
  width: number;
  height: number;
  label: string;
}

interface TraceTreeLayout {
  nodes: TraceNodePosition[];
  edges: TraceEdgePosition[];
  groups: TraceGroupPosition[];
  width: number;
  height: number;
}

export function layoutTraceCallTree(
  roots: TraceCallNode[],
  view?: { numbers: ReadonlyMap<string, number>; grouped: boolean },
) {
  const numbers = view?.numbers ?? numberTraceCalls(roots);
  if (view)
    return { ...(view.grouped ? layoutTraceGroups(roots) : layoutHttpCalls(roots)), numbers };
  const remaining = [...roots];
  while (remaining.length) {
    const node = remaining.pop()!;
    if (
      node.row.parsed.methodName ||
      node.row.parsed.queueEvent ||
      node.row.parsed.fields?.traceMethodRpc === true
    ) {
      return { ...layoutTraceGroups(roots), numbers };
    }
    for (const child of node.children) remaining.push(child);
  }
  return { ...layoutHttpCalls(roots), numbers };
}

function layoutHttpCalls(roots: TraceCallNode[]): TraceTreeLayout {
  const columnGap = 38;
  const rowGap = 100;
  const padding = 24;
  const nodes: TraceNodePosition[] = [];
  const edges: TraceEdgePosition[] = [];
  let nextColumn = 0;
  let deepest = 0;

  function place(node: TraceCallNode, depth: number): number {
    const y = padding + depth * (TRACE_NODE_SIZE.height + rowGap);
    const positioned = { node, x: 0, y, ...TRACE_NODE_SIZE };
    nodes.push(positioned);
    deepest = Math.max(deepest, depth);
    const children = node.children.map((child) => place(child, depth + 1));
    const center = children.length
      ? (children[0] + children[children.length - 1]) / 2
      : padding + TRACE_NODE_SIZE.width / 2 + nextColumn++ * (TRACE_NODE_SIZE.width + columnGap);
    positioned.x = center - TRACE_NODE_SIZE.width / 2;

    const fromY = y + TRACE_NODE_SIZE.height;
    const toY = fromY + rowGap;
    for (const [index, target] of children.entries()) {
      const child = node.children[index];
      const { fields } = child.row.parsed;
      const from = {
        x:
          center +
          (children.length === 1 ? 17 : tracePortOffset(positioned.width, index, children.length)),
        y: fromY,
      };
      const to = { x: target - 17, y: toY };
      // Keep both port tangents vertical. Wider branches ease into the turn for longer.
      const handle = Math.min(rowGap * 0.74, rowGap * 0.47 + Math.abs(to.x - from.x) * 0.095);
      edges.push({
        id: child.id,
        parentId: node.id,
        path: `M ${from.x} ${from.y} C ${from.x} ${from.y + handle}, ${to.x} ${to.y - handle}, ${to.x} ${to.y}`,
        from,
        to,
        depth,
        failed:
          Boolean(child.viaHiddenFailed) ||
          traceCallStatus(child.row.parsed, child.row.entry.level) === 'failed',
        highPriority: fields?.priority === 'high',
        viaHidden: child.viaHidden,
      });
    }
    return center;
  }

  roots.forEach((root) => place(root, 0));
  return {
    nodes,
    edges,
    groups: [],
    width: padding * 2 + Math.max(1, nextColumn) * (TRACE_NODE_SIZE.width + columnGap) - columnGap,
    height: padding * 2 + TRACE_NODE_SIZE.height + deepest * (TRACE_NODE_SIZE.height + rowGap),
  };
}

const GROUP_COLUMN_WIDTH = 312;
const GROUP_COLUMN_GAP = 34;
const GROUP_TOP = 32;
const GROUP_INSET = 20;
const GROUP_GAP = 54;
const BRANCH_GAP = 66;
const GROUP_PADDING = 24;
const ROW_GAP = 34;
const METHOD_PORT_GAP = 4;
const BRANCH_OFFSETS = [0, 32, 14] as const;
const METHOD_NODE = { width: 282, height: 76 };
const HTTP_NODE = { width: GROUP_COLUMN_WIDTH, height: 102 };

function traceNodeSize(node: TraceCallNode) {
  const kind = traceNodeKind(node);
  return kind === 'gateway' || kind === 'service' ? HTTP_NODE : METHOD_NODE;
}

interface TraceServiceGroup {
  root: TraceCallNode;
  rows: (TraceNodePosition & { depth: number; parentId?: string })[];
  branches: { parentId: string; group: TraceServiceGroup }[];
  width: number;
  height: number;
  subtreeWidth: number;
}

interface TraceGroupLink {
  source: TraceNodePosition;
  target: TraceNodePosition;
  depth: number;
  kind: 'inside' | 'between';
}

function collectTraceGroup(root: TraceCallNode): TraceServiceGroup {
  const rows: TraceServiceGroup['rows'] = [];
  const branches: TraceServiceGroup['branches'] = [];
  const rootHeight = traceNodeSize(root).height;
  let nextColumn = 0;
  let height = 0;

  function add(node: TraceCallNode, depth: number, parentId?: string): number {
    const size = traceNodeSize(node);
    const y =
      GROUP_TOP + (depth ? rootHeight + ROW_GAP + (depth - 1) * (METHOD_NODE.height + ROW_GAP) : 0);
    const row = { node, depth, parentId, x: 0, y, ...size };
    rows.push(row);
    height = Math.max(height, y + size.height + GROUP_INSET);

    const children: number[] = [];
    for (const child of node.children) {
      // Only keep execution within this exact service invocation inside the boundary.
      if (
        root.viewGroupId === undefined
          ? isLocalTraceAction(root, child)
          : root.viewGroupId === child.viewGroupId
      ) {
        children.push(add(child, depth + 1, node.id));
      } else {
        branches.push({ parentId: node.id, group: collectTraceGroup(child) });
      }
    }
    const center = children.length
      ? (children[0] + children[children.length - 1]) / 2
      : GROUP_INSET +
        GROUP_COLUMN_WIDTH / 2 +
        nextColumn++ * (GROUP_COLUMN_WIDTH + GROUP_COLUMN_GAP);
    row.x = center - size.width / 2;
    return center;
  }

  add(root, 0);
  const width =
    GROUP_INSET * 2 + nextColumn * GROUP_COLUMN_WIDTH + (nextColumn - 1) * GROUP_COLUMN_GAP;
  const branchWidth = branches.reduce((width, branch) => width + branch.group.subtreeWidth, 0);
  const subtreeWidth = Math.max(width, branchWidth + (branches.length - 1) * GROUP_GAP);
  return { root, rows, branches, width, height, subtreeWidth };
}

function layoutTraceGroups(roots: TraceCallNode[]): TraceTreeLayout {
  const nodes: TraceNodePosition[] = [];
  const edges: TraceEdgePosition[] = [];
  const groups: TraceGroupPosition[] = [];
  let bottom = 0;

  function position(group: TraceServiceGroup, left: number, top: number, depth: number) {
    const { root, rows, branches, subtreeWidth, width, height } = group;
    const x = left + (subtreeWidth - width) / 2;
    const kind = traceNodeKind(root);
    const service = root.row.entry.service || '未知服务';
    const label =
      kind === 'gateway' ? '入口网关' : `${service} · ${kind === 'worker' ? 'Worker' : '服务边界'}`;
    groups.push({ id: root.id, x, y: top, width, height, label });
    bottom = Math.max(bottom, top + height);
    const local = new Map<string, TraceNodePosition>();
    const localParents = new Set<string>();
    const links = new Map<string, TraceGroupLink[]>();
    function connect(link: TraceGroupLink) {
      const id = link.source.node.id;
      const siblings = links.get(id);
      if (siblings) siblings.push(link);
      else links.set(id, [link]);
    }
    for (const row of rows) {
      const item = { ...row, x: x + row.x, y: top + row.y, groupId: root.id };
      local.set(row.node.id, item);
      nodes.push(item);

      const parent = row.parentId ? local.get(row.parentId) : undefined;
      if (parent) {
        localParents.add(parent.node.id);
        connect({ source: parent, target: item, depth: depth + row.depth - 1, kind: 'inside' });
      }
    }

    let childLeft = left;
    for (const [index, branch] of branches.entries()) {
      const source = local.get(branch.parentId)!;
      const offset = BRANCH_OFFSETS[index % BRANCH_OFFSETS.length];
      const target = position(
        branch.group,
        childLeft,
        top + height + BRANCH_GAP + offset,
        depth + 1,
      );
      childLeft += branch.group.subtreeWidth + GROUP_GAP;
      connect({ source, target, depth, kind: 'between' });
    }

    const detours = [...links.values()]
      .flat()
      .filter(({ source, kind }) => kind === 'between' && localParents.has(source.node.id));
    const rowsByY = new Map<number, TraceGroupLink[]>();
    for (const link of detours) {
      const y = link.source.y + link.source.height;
      const sameRow = rowsByY.get(y);
      if (sameRow) sameRow.push(link);
      else rowsByY.set(y, [link]);
    }
    const departures = new Map<TraceGroupLink, number>();
    for (const [y, linksAtY] of rowsByY) {
      linksAtY.sort((a, b) => a.target.x - b.target.x);
      linksAtY.forEach((link, index) => {
        departures.set(link, y + 6 + ((ROW_GAP - 12) * (index + 1)) / (linksAtY.length + 1));
      });
    }
    const gutters = new Map<TraceGroupLink, number>();
    const midpoint = x + width / 2;
    const sides = [
      detours.filter(({ target }) => target.x + target.width / 2 < midpoint),
      detours.filter(({ target }) => target.x + target.width / 2 >= midpoint),
    ];
    for (const [side, sideLinks] of sides.entries()) {
      sideLinks.sort((a, b) => a.target.x - b.target.x);
      sideLinks.forEach((link, index) => {
        const offset = 8 + ((GROUP_PADDING - 12) * (index + 1)) / (sideLinks.length + 1);
        gutters.set(link, side === 0 ? x - offset : x + width + offset);
      });
    }

    // Order ports by each target's position so adjacent branches fan out instead of sharing a stem.
    for (const siblings of links.values()) {
      siblings.sort((a, b) => a.target.x + a.target.width / 2 - b.target.x - b.target.width / 2);
      for (const [index, link] of siblings.entries()) {
        const { source, target, kind } = link;
        const inset = kind === 'inside' ? METHOD_PORT_GAP : 0;
        const from = {
          x: source.x + source.width / 2 + tracePortOffset(source.width, index, siblings.length),
          y: source.y + source.height + inset,
        };
        const to = { x: target.x + target.width / 2, y: target.y - inset };
        const frameBottom = top + height;
        const gutter = gutters.get(link);
        let path: string;
        if (kind === 'inside') {
          const control = (to.y - from.y) * 0.63;
          path =
            from.x === to.x
              ? `M ${from.x} ${from.y} V ${to.y}`
              : `M ${from.x} ${from.y} C ${from.x} ${from.y + control}, ${to.x} ${to.y - control}, ${to.x} ${to.y}`;
        } else {
          const turnY = (frameBottom + to.y) / 2;
          const exitX = gutter ?? from.x;
          const departure = departures.get(link);
          const exit = departure === undefined ? '' : ` V ${departure} H ${exitX}`;
          path = `M ${from.x} ${from.y}${exit} V ${frameBottom} C ${exitX} ${turnY}, ${to.x} ${turnY}, ${to.x} ${to.y}`;
        }
        edges.push(
          groupEdge(target.node, source.node, {
            from,
            to,
            depth: link.depth,
            kind,
            gutterX: gutter,
            path,
          }),
        );
      }
    }
    return local.get(root.id)!;
  }

  let left = GROUP_PADDING;
  for (const root of roots) {
    const group = collectTraceGroup(root);
    position(group, left, GROUP_PADDING, 0);
    left += group.subtreeWidth + GROUP_GAP;
  }
  return {
    nodes,
    edges,
    groups,
    width: Math.max(GROUP_PADDING * 2, left - GROUP_GAP + GROUP_PADDING),
    height: bottom + GROUP_PADDING,
  };
}

function groupEdge(
  child: TraceCallNode,
  parent: TraceCallNode,
  path: Pick<TraceEdgePosition, 'from' | 'to' | 'depth' | 'kind' | 'path' | 'gutterX'>,
): TraceEdgePosition {
  return {
    id: child.id,
    parentId: parent.id,
    ...path,
    failed:
      Boolean(child.viaHiddenFailed) ||
      traceCallStatus(child.row.parsed, child.row.entry.level) === 'failed',
    highPriority: child.row.parsed.fields?.priority === 'high',
    viaHidden: child.viaHidden,
  };
}
