import type { TRACE_LOG_ERROR_KINDS } from '../../constants/trace-log.constants';

export interface TraceLogEntry {
  timestampNs: string;
  service: string;
  instance: string;
  instanceAddress: string | null;
  level: string | null;
  message: string;
}

export interface TraceLogPreview extends TraceLogEntry {
  entryId: string;
}

export interface TraceLogResult {
  list: TraceLogPreview[];
  truncated: boolean;
  nextStructureBeforeNs?: string;
}

export interface TraceLogErrorSummary {
  traceId: string;
  timestampNs: string;
  service: string;
  kind: (typeof TRACE_LOG_ERROR_KINDS)[number];
  operation?: string;
  status?: number;
}

export interface TraceLogTimeRange {
  startAtMs?: number;
  endAtMs?: number;
}

export interface TraceLogScope extends TraceLogTimeRange {
  job?: string;
}

export interface TraceLogErrorFilters extends TraceLogScope {
  service?: string;
  kind?: TraceLogErrorSummary['kind'];
  status?: number;
  rangeMinutes?: number;
}

export interface TraceLogErrorResult {
  list: TraceLogErrorSummary[];
  truncated: boolean;
}

export interface TraceLogEntryIdentity {
  timestampNs: string;
  service: string;
  instance: string;
  digest: string;
}

export interface LokiLogQuery {
  query: string;
  start: string;
  end: string;
  limit: number;
  direction?: 'forward' | 'backward';
}

export interface LokiStream {
  stream: {
    service?: string;
    instance?: string;
    instance_address?: string;
    level?: string;
  };
  values: [timestampNs: string, message: string, metadata?: { level?: string }][];
}

export interface TraceMetric {
  metric: { service: string; verb: string; endpoint: string };
  value: [number, string];
}
