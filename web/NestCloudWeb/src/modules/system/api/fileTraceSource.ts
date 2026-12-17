import { createContext, useContext } from 'react';
import {
  TraceLogApi,
  type TraceLogScope,
  type TraceErrorFiltersValue,
  type TraceErrorItem,
  type RankedRoute,
  type RankingFilters,
  type TraceLogEntry,
  type SlowRequest,
} from './traceLogApi';

type Event = {
  schemaVersion: 1;
  traceId: string;
  spanId: string;
  parentSpanId?: string | null;
  kind: 'http' | 'method' | 'rpc' | 'queue';
  name: string;
  service: string;
  instance: string;
  durationMs: number;
  startedAtMs: number;
  outcome: string;
  method?: string;
  context?: string;
  status?: number;
  httpDetails?: object;
  methodDetails?: object;
};
type RecordLine = { event: Event; entry: TraceLogEntry; file: File; start: number; end: number };
const importLimitMiB = 500;
const chunkBytes = 2 * 1024 * 1024;

// 按换行字节定位原文。跨块的 UTF-8 字符由同一个解码器拼接。
async function* readLines(file: File) {
  const decoder = new TextDecoder();
  let start = 0;
  let partial = '';
  for (let offset = 0; offset < file.size; offset += chunkBytes) {
    const bytes = new Uint8Array(await file.slice(offset, offset + chunkBytes).arrayBuffer());
    let from = 0;
    for (let i = bytes.indexOf(10); i !== -1; i = bytes.indexOf(10, from)) {
      const raw = partial + decoder.decode(bytes.subarray(from, i));
      const end = offset + i;
      const cr = raw.endsWith('\r');
      yield { raw: cr ? raw.slice(0, -1) : raw, start, end: cr ? end - 1 : end };
      partial = '';
      start = end + 1;
      from = i + 1;
    }
    partial += decoder.decode(bytes.subarray(from), { stream: true });
  }
  if (start < file.size) yield { raw: partial + decoder.decode(), start, end: file.size };
}

function valid(event: Event) {
  return (
    event?.schemaVersion === 1 &&
    typeof event.traceId === 'string' &&
    /^(?!0{32}$)[a-f0-9]{32}$/i.test(event.traceId) &&
    typeof event.spanId === 'string' &&
    /^(?!0{16}$)[a-f0-9]{16}$/i.test(event.spanId) &&
    (event.parentSpanId === undefined ||
      event.parentSpanId === null ||
      (typeof event.parentSpanId === 'string' && /^[a-f0-9]{16}$/i.test(event.parentSpanId))) &&
    ['method', 'http', 'queue', 'rpc'].includes(event.kind) &&
    [
      'context',
      'targetService',
      'targetInstance',
      'upstreamAddress',
      'path',
      'route',
      'routePath',
      'url',
    ].every((key) => {
      const value = Reflect.get(event, key);
      return value === undefined || typeof value === 'string';
    }) &&
    [event.service, event.name, event.instance].every(
      (value) => typeof value === 'string' && value.length > 0,
    ) &&
    Number.isSafeInteger(event.startedAtMs) &&
    event.startedAtMs >= 0 &&
    Number.isFinite(event.durationMs) &&
    event.durationMs >= 0 &&
    event.startedAtMs + event.durationMs < 8640000000000000 &&
    ['succeeded', 'failed', 'aborted'].includes(event.outcome) &&
    (event.status === undefined || Number.isInteger(event.status)) &&
    (event.method === undefined || typeof event.method === 'string')
  );
}

let nextId = 0;
export class FileTraceSource {
  readonly id = 'local-' + ++nextId;
  readonly records: RecordLine[] = [];
  readonly traces = new Map<string, RecordLine[]>();
  skipped = 0;
  constructor(readonly name: string) {}
  static async load(files: File[]) {
    if (files.reduce((sum, file) => sum + file.size, 0) > importLimitMiB * 1024 * 1024)
      throw new Error('单次导入上限为 ' + importLimitMiB + ' MiB，请分批选择。');
    const source = new FileTraceSource(files.map((file) => file.name).join('、'));
    for (const file of files) {
      for await (const { raw, start, end } of readLines(file)) {
        if (!raw.trim()) continue;
        try {
          const data = JSON.parse(raw) as Event;
          if (!valid(data)) {
            source.skipped++;
            continue;
          }
          const { httpDetails: _http, methodDetails: _method, ...event } = data;
          event.traceId = event.traceId.toLowerCase();
          const timestampNs = String(
            BigInt(event.startedAtMs) * 1000000n + BigInt(Math.round(event.durationMs * 1000000)),
          );
          const entry = {
            entryId: source.id + '-' + source.records.length,
            service: event.service,
            instance: event.instance,
            instanceAddress: null,
            level: 'INFO',
            timestampNs,
            message: JSON.stringify(event),
          };
          const line = { event, entry, file, start, end };
          source.records.push(line);
          const trace = source.traces.get(event.traceId) ?? [];
          trace.push(line);
          source.traces.set(event.traceId, trace);
        } catch {
          source.skipped++;
        }
      }
    }
    if (!source.records.length)
      throw new Error('未找到有效的 TraceEvent V1 日志，请选择每行一条 JSON 的日志文件。');
    return source;
  }
  private select(scope: TraceLogScope, rows = this.records) {
    if (!scope.startDate || !scope.endDate) return rows;
    const start = new Date(scope.startDate + 'T00:00:00').getTime();
    const end = new Date(scope.endDate + 'T00:00:00');
    end.setDate(end.getDate() + 1);
    return rows.filter(
      ({ event }) => event.startedAtMs >= start && event.startedAtMs < end.getTime(),
    );
  }
  async query(traceId: string, scope: TraceLogScope = {}) {
    const list = this.select(scope, this.traces.get(traceId.toLowerCase()) ?? [])
      .map((x) => x.entry)
      .sort((a, b) => Number(BigInt(a.timestampNs) - BigInt(b.timestampNs)));
    return { list, truncated: false, incompleteStructure: false };
  }
  async detail(traceId: string, entryId: string) {
    const row = this.traces.get(traceId.toLowerCase())?.find((x) => x.entry.entryId === entryId);
    if (!row) throw new Error('文件中未找到该日志');
    return { message: await row.file.slice(row.start, row.end).text() };
  }
  async errors(filters: TraceErrorFiltersValue) {
    const latest = new Map<string, TraceErrorItem>();
    for (const { event, entry } of this.select(filters)) {
      const { service, traceId, status, outcome } = event;
      const kind = event.kind === 'queue' ? 'log' : event.kind;
      if (outcome !== 'failed' && (status ?? 0) < 400) continue;
      if (
        (filters.service && service !== filters.service) ||
        (filters.kind && kind !== filters.kind) ||
        (filters.status && status !== filters.status)
      )
        continue;
      const prior = latest.get(traceId);
      if (prior && BigInt(prior.timestampNs) >= BigInt(entry.timestampNs)) continue;
      latest.set(traceId, {
        traceId,
        service,
        status,
        kind,
        timestampNs: entry.timestampNs,
        operation: [event.method, event.name.split(/[?#]/)[0]].filter(Boolean).join(' '),
      });
    }
    const list = [...latest.values()].sort((a, b) =>
      Number(BigInt(b.timestampNs) - BigInt(a.timestampNs)),
    );
    return { list: list.slice(0, 50), truncated: list.length > 50 };
  }
  private http(filters: RankingFilters) {
    return this.select(filters).filter(
      ({ event: e }) =>
        e.kind === 'http' &&
        e.context !== 'GlobalExceptionFilter' &&
        e.method &&
        /^\/[^?#\s]*$/.test(e.name) &&
        (!filters.service || e.service === filters.service),
    );
  }
  async ranking(filters: RankingFilters) {
    const groups = new Map<string, { row: RankedRoute; values: number[] }>();
    for (const { event } of this.http(filters)) {
      const { service, method, durationMs } = event;
      const route = event.name.split(/[?#]/)[0];
      const key = JSON.stringify([service, method, route]);
      let group = groups.get(key);
      if (!group) {
        group = {
          row: {
            service,
            method: method!,
            route,
            count: 0,
            slowCount: 0,
            averageMs: 0,
            p95Ms: 0,
            maxMs: 0,
          },
          values: [],
        };
        groups.set(key, group);
      }
      group.values.push(durationMs);
      group.row.count++;
      if (durationMs >= filters.thresholdMs) group.row.slowCount++;
    }
    const list = Array.from(groups.values(), ({ row, values }) => {
      values.sort((a, b) => a - b);
      const pos = (values.length - 1) * 0.95;
      const low = Math.floor(pos);
      row.p95Ms = values[low] + (values[Math.ceil(pos)] - values[low]) * (pos - low);
      row.maxMs = values[values.length - 1];
      row.averageMs = values.reduce((sum, n) => sum + n, 0) / values.length;
      return row;
    });
    return {
      list: list.sort(
        (a, b) => b.p95Ms - a.p95Ms || b.count - a.count || a.route.localeCompare(b.route),
      ),
    };
  }
  async slow(filters: RankingFilters, row: RankedRoute) {
    const list: SlowRequest[] = [];
    for (const { event, entry } of this.http(filters)) {
      if (
        event.service === row.service &&
        event.method === row.method &&
        event.name.split(/[?#]/)[0] === row.route &&
        event.durationMs >= filters.thresholdMs
      )
        list.push({
          timestampNs: entry.timestampNs,
          traceId: event.traceId,
          status: event.status ?? null,
          durationMs: event.durationMs,
        });
    }
    list.sort((a, b) => Number(BigInt(b.timestampNs) - BigInt(a.timestampNs)));
    return { list: list.slice(0, 10) };
  }
}
export const FileSourceContext = createContext<FileTraceSource | null>(null);
export function useTraceSource() {
  const file = useContext(FileSourceContext);
  return { api: file ?? TraceLogApi, sourceId: file?.id ?? 'online', file };
}
