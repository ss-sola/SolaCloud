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

export interface TraceErrorFiltersValue extends TraceDateRange {
  service?: string;
  kind?: TraceErrorItem['kind'];
  status?: number;
}

interface TraceLogPage {
  list: TraceLogEntry[];
  truncated: boolean;
  nextStructureBeforeNs?: string;
}

function traceWindow(range?: TraceDateRange) {
  if (!range?.startDate || !range.endDate) return {};
  const start = new Date(`${range.startDate}T00:00:00`);
  const end = new Date(`${range.endDate}T00:00:00`);
  end.setDate(end.getDate() + 1);
  return { startAtMs: start.getTime(), endAtMs: end.getTime() };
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
  errors(filters: TraceErrorFiltersValue, signal: AbortSignal) {
    const { service, kind, status } = filters;
    return ApiClient.request<{ list: TraceErrorItem[]; truncated: boolean }>(
      '/api/system/trace-logs/errors',
      { query: { service, kind, status, ...traceWindow(filters) }, signal },
    );
  },
  async query(traceId: string, range?: TraceDateRange) {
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
    options: { signal: AbortSignal; range?: TraceDateRange },
  ) {
    return ApiClient.request<{ message: string }>('/api/system/trace-logs/detail', {
      query: { traceId, entryId, ...traceWindow(options.range) },
      signal: options.signal,
    });
  },
};
