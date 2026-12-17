import type { TraceDateRange, TraceLogEntry } from '../api/traceLogApi';
import {
  buildTraceCallTree,
  formatTraceRequest,
  numberTraceCalls,
  traceCallStatus,
  traceNodeKind,
  type TraceCallNode,
} from './traceLogPresentation';

interface TraceLogExportInput {
  traceId: string;
  job?: string;
  range?: TraceDateRange;
  list: TraceLogEntry[];
  truncated: boolean;
  incompleteStructure: boolean;
}

export function buildTraceLogExport({
  traceId,
  job,
  range,
  list,
  truncated,
  incompleteStructure,
}: TraceLogExportInput) {
  const roots = buildTraceCallTree(list);
  const numbers = numberTraceCalls(roots);
  const nodes: { node: TraceCallNode; parentId: string | null }[] = roots.map((node) => ({
    node,
    parentId: null,
  }));
  for (const { node } of nodes) {
    for (const child of node.children) nodes.push({ node: child, parentId: node.id });
  }

  const calls = nodes
    .map(({ node, parentId }) => {
      const { parsed, entry, timestampNs } = node.row;
      const { fields, methodName, queueEvent, context } = parsed;
      return {
        id: node.id,
        parentId,
        sequence: numbers.get(node.id)!,
        kind: traceNodeKind(node),
        operation: methodName ?? queueEvent?.name ?? formatTraceRequest(fields) ?? context ?? null,
        service: entry.service,
        instance: entry.instance,
        instanceAddress: entry.instanceAddress,
        timestampNs,
        durationMs: fields?.durationMs ?? null,
        outcome: traceCallStatus(parsed, entry.level),
        httpStatus: fields?.status ?? null,
        missingParent: node.missingParent ?? false,
        entryIds: node.logs.map((log) => log.entryId),
      };
    })
    .sort((left, right) => left.sequence - right.sequence);

  return {
    schemaVersion: 1,
    traceId,
    job: job ?? null,
    dateRange:
      range?.startDate && range.endDate
        ? { startDate: range.startDate, endDate: range.endDate }
        : null,
    truncated,
    incompleteStructure,
    calls,
    logs: list,
  };
}

export function downloadTraceLog(input: TraceLogExportInput) {
  const contents = JSON.stringify(buildTraceLogExport(input), null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `trace-${input.traceId}.json`;
  link.hidden = true;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
