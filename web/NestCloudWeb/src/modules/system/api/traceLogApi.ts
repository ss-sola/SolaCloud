import { ApiClient } from '../../../shared/api/apiClient';

export interface TraceLogEntry {
  entryId: string;
  timestampNs: string;
  service: string;
  instance: string;
  instanceAddress: string | null;
  level: string | null;
  message: string;
}

export interface TraceErrorItem {
  traceId: string;
  timestampNs: string;
  service: string;
  kind: 'http' | 'rpc' | 'method' | 'log';
  operation?: string;
  status?: number;
}

export interface TraceDateRange {
  startDate?: string;
  endDate?: string;
}

export interface TraceLogScope extends TraceDateRange {
  job?: string;
}

export interface TraceErrorFiltersValue extends TraceLogScope {
  service?: string;
  kind?: TraceErrorItem['kind'];
  status?: number;
}

export interface RankingFilters extends TraceLogScope {
  service?: string;
  thresholdMs: number;
}
export interface RankedRoute {
  service: string;
  method: string;
  route: string;
  count: number;
  slowCount: number;
  averageMs: number;
  p95Ms: number;
  maxMs: number;
}
export interface SlowRequest {
  timestampNs: string;
  traceId: string;
  durationMs: number;
  status: number | null;
}

interface TraceLogPage {
  list: TraceLogEntry[];
  truncated: boolean;
  nextStructureBeforeNs?: string;
}

function traceWindow(range?: TraceLogScope) {
  const source = range?.job ? { job: range.job } : {};
  if (!range?.startDate || !range.endDate) return source;
  const start = new Date(`${range.startDate}T00:00:00`);
  const end = new Date(`${range.endDate}T00:00:00`);
  end.setDate(end.getDate() + 1);
  return { ...source, startAtMs: start.getTime(), endAtMs: end.getTime() };
}

function queryPage(
  traceId: string,
  window: ReturnType<typeof traceWindow>,
  structureBeforeNs?: string,
) {
  return ApiClient.get<TraceLogPage>('/api/system/trace-logs', {
    traceId,
    structureBeforeNs,
    ...window,
  });
}

function compareEntries(left: TraceLogEntry, right: TraceLogEntry) {
  const leftTime = BigInt(left.timestampNs);
  const rightTime = BigInt(right.timestampNs);
  if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1;
  if (left.entryId === right.entryId) return 0;
  return left.entryId < right.entryId ? -1 : 1;
}

export const TraceLogApi = {
  ranking(filters: RankingFilters, signal: AbortSignal) {
    return ApiClient.request<{ list: RankedRoute[] }>('/api/system/trace-logs/ranking', {
      signal,
      query: {
        ...traceWindow(filters),
        service: filters.service,
        thresholdMs: filters.thresholdMs,
      },
    });
  },
  slow(filters: RankingFilters, row: RankedRoute, signal: AbortSignal) {
    return ApiClient.request<{ list: SlowRequest[] }>('/api/system/trace-logs/slow', {
      signal,
      query: {
        ...traceWindow(filters),
        service: row.service,
        method: row.method,
        route: row.route,
        thresholdMs: filters.thresholdMs,
      },
    });
  },
  sources(signal: AbortSignal) {
    return ApiClient.request<{ jobs: string[] }>('/api/system/trace-logs/sources', { signal });
  },
  errors(filters: TraceErrorFiltersValue, signal: AbortSignal) {
    const { service, kind, status } = filters;
    return ApiClient.request<{ list: TraceErrorItem[]; truncated: boolean }>(
      '/api/system/trace-logs/errors',
      { query: { service, kind, status, ...traceWindow(filters) }, signal },
    );
  },
  async query(traceId: string, range?: TraceLogScope) {
    const window = traceWindow(range);
    const first = await queryPage(traceId, window);
    const entries = new Map(first.list.map((entry) => [entry.entryId, entry]));
    let cursor = first.nextStructureBeforeNs;
    let previous: bigint | undefined;
    let incompleteStructure = false;
    while (cursor !== undefined) {
      if (!/^[1-9][0-9]{0,18}$/.test(cursor)) {
        incompleteStructure = true;
        break;
      }
      const before = BigInt(cursor);
      if (previous !== undefined && before >= previous) {
        incompleteStructure = true;
        break;
      }
      try {
        const page = await queryPage(traceId, window, cursor);
        for (const entry of page.list) {
          if (!entries.has(entry.entryId)) entries.set(entry.entryId, entry);
        }
        previous = before;
        cursor = page.nextStructureBeforeNs;
      } catch {
        incompleteStructure = true;
        break;
      }
    }
    return {
      list: [...entries.values()].sort(compareEntries),
      truncated: first.truncated,
      incompleteStructure,
    };
  },
  detail(
    traceId: string,
    entryId: string,
    options: { signal: AbortSignal; range?: TraceLogScope },
  ) {
    return ApiClient.request<{ message: string }>('/api/system/trace-logs/detail', {
      query: { traceId, entryId, ...traceWindow(options.range) },
      signal: options.signal,
    });
  },
};
