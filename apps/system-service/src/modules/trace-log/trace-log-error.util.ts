import {
  TRACE_ID_PATTERN,
  TRACE_LOG_ERRORS,
  TRACE_LOG_SERVICE_PATTERN,
  TRACE_TIMESTAMP_PATTERN,
} from '../../constants/trace-log.constants';
import type {
  LokiStream,
  TraceLogEntry,
  TraceLogErrorFilters,
  TraceLogErrorResult,
  TraceLogErrorSummary,
} from './trace-log.types';
import { TraceLogUtil } from './trace-log.util';

const METHOD_NAME = /^[\p{L}_$][\p{L}\p{N}_$.]*$/u;
const HTTP_METHOD = /^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE)$/;
const ROUTE_PATH = /^\/(?!\/)[a-z\d_./:{}*+~-]*$/i;

export class TraceLogErrorUtil {
  static summarize(
    streams: LokiStream[],
    { service, kind, status }: TraceLogErrorFilters,
  ): TraceLogErrorResult {
    const candidates = TraceLogUtil.toPreviews(
      streams.map((stream) => ({
        ...stream,
        values: stream.values.filter(([time]) => TRACE_TIMESTAMP_PATTERN.test(time)),
      })),
    ).reverse();
    const summaries = new Map<string, TraceLogErrorSummary>();
    for (const entry of candidates) {
      const summary = this.classify(entry);
      if (
        !summary ||
        (service !== undefined && summary.service !== service) ||
        (kind !== undefined && summary.kind !== kind) ||
        (status !== undefined && summary.status !== status)
      )
        continue;
      if (!summaries.has(summary.traceId)) summaries.set(summary.traceId, summary);
      if (summaries.size > TRACE_LOG_ERRORS.limit) break;
    }
    return {
      list: [...summaries.values()].slice(0, TRACE_LOG_ERRORS.limit),
      truncated:
        candidates.length > TRACE_LOG_ERRORS.candidates || summaries.size > TRACE_LOG_ERRORS.limit,
    };
  }

  private static classify(entry: TraceLogEntry): TraceLogErrorSummary | undefined {
    try {
      const fields = JSON.parse(entry.message) as Record<string, unknown>;
      const { traceId, kind, outcome, method, name, status } = fields;
      if (
        fields.schemaVersion !== 1 ||
        typeof traceId !== 'string' ||
        !TRACE_ID_PATTERN.test(traceId) ||
        (outcome !== 'failed' && !this.errorStatus(status))
      )
        return;
      const summary: TraceLogErrorSummary = {
        traceId: traceId.toLowerCase(),
        timestampNs: entry.timestampNs,
        service: TRACE_LOG_SERVICE_PATTERN.test(entry.service) ? entry.service : '',
        kind: 'log',
      };
      if (kind === 'method') {
        summary.kind = 'method';
        summary.operation = this.methodOperation(name);
      }
      if (kind === 'http' || kind === 'rpc') {
        summary.kind = kind;
        const path =
          typeof method === 'string' && typeof name === 'string'
            ? name.startsWith(method + ' ')
              ? name.slice(method.length + 1)
              : name
            : undefined;
        summary.operation =
          kind === 'rpc' && !method
            ? this.methodOperation(name)
            : this.httpOperation({ method, path });
        if (typeof status === 'number' && Number.isInteger(status) && status >= 100 && status < 600)
          summary.status = status;
      }
      return summary;
    } catch {
      return;
    }
  }

  private static methodOperation(name: unknown): string | undefined {
    if (
      typeof name === 'string' &&
      name.length <= TRACE_LOG_ERRORS.operationLength &&
      METHOD_NAME.test(name)
    )
      return name;
  }

  private static errorStatus(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isInteger(value) && value >= 400 && value < 600
      ? value
      : undefined;
  }

  private static httpOperation({
    method,
    path,
    route,
    routePath,
  }: Record<string, unknown>): string | undefined {
    if (typeof method !== 'string' || !HTTP_METHOD.test(method)) return;
    const value = routePath ?? path ?? route;
    if (typeof value !== 'string') return;
    const cleanPath = value.split(/[?#]/, 1)[0];
    const operation = `${method} ${cleanPath}`;
    if (operation.length <= TRACE_LOG_ERRORS.operationLength && ROUTE_PATH.test(cleanPath))
      return operation;
  }
}
