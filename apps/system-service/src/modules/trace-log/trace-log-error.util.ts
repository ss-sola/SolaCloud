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

const TRACE_PREFIX =
  /^\[[^\]\r\n]+\]\s+([A-Z]+)\s+\[traceId=([a-f0-9]{32})(?: spanId=[a-f0-9]{16})?\]\s*(?:\[([^\]\r\n]+)\]\s*)?/i;
const HTTP_LOGGERS = new Set([
  'GatewayProxyService',
  'SystemRequestLog',
  'ServiceRequestLog',
  'HttpAccess',
  'GlobalExceptionFilter',
]);
const METHOD_NAME = /^[\p{L}_$][\p{L}\p{N}_$.]*$/u;
const HTTP_METHOD = /^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE)$/;
const ROUTE_PATH = /^\/(?!\/)[a-z\d_./:{}*+~-]*$/i;

export class TraceLogErrorUtil {
  static summarize(
    streams: LokiStream[],
    { service, kind, status }: TraceLogErrorFilters,
  ): TraceLogErrorResult {
    const candidates = TraceLogUtil.toEntries(
      streams.map((stream) => ({
        ...stream,
        values: stream.values.filter(([timestampNs]) => TRACE_TIMESTAMP_PATTERN.test(timestampNs)),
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
    const prefix = TRACE_PREFIX.exec(entry.message);
    if (!prefix || !TRACE_ID_PATTERN.test(prefix[2])) return;
    const [header, level, traceId, logger] = prefix;
    const base = {
      traceId: traceId.toLowerCase(),
      timestampNs: entry.timestampNs,
      service: TRACE_LOG_SERVICE_PATTERN.test(entry.service) ? entry.service : '',
    };
    if (
      logger === 'TraceMethod' ||
      logger === 'RemoteClientBase' ||
      logger === 'BullMQTrace' ||
      HTTP_LOGGERS.has(logger)
    ) {
      const summary = this.structuredFailure(logger, entry.message.slice(header.length));
      if (summary) return { ...base, ...summary };
    }
    if (level.toUpperCase() === 'ERROR' || entry.level?.toUpperCase() === 'ERROR') {
      return { ...base, kind: 'log' };
    }
  }

  private static structuredFailure(
    logger: string,
    payload: string,
  ): Pick<TraceLogErrorSummary, 'kind' | 'operation' | 'status'> | undefined {
    const line = payload.split(/\r?\n/, 1)[0];
    if (!line.startsWith('{')) return;
    // The producer appends its bodies last. Parse only the summary, including when Loki clipped a body.
    const bodyIndex = line.indexOf(
      logger === 'TraceMethod' ? ',"methodDetails":{' : ',"httpDetails":{',
    );
    try {
      const fields = JSON.parse(bodyIndex < 0 ? line : line.slice(0, bodyIndex) + '}') as Record<
        string,
        unknown
      >;
      const status = this.errorStatus(fields.status);
      if (logger === 'BullMQTrace') {
        if (fields.kind === 'queue' && fields.outcome === 'failed') return { kind: 'log' };
        return;
      }
      if (logger === 'TraceMethod') {
        if (fields.kind !== 'method' || fields.outcome !== 'failed') return;
        const operation =
          typeof fields.name === 'string' &&
          fields.name.length <= TRACE_LOG_ERRORS.operationLength &&
          METHOD_NAME.test(fields.name)
            ? fields.name
            : undefined;
        return { kind: 'method', operation };
      }
      const rpc = logger === 'RemoteClientBase';
      if (!status && !(rpc && (fields.outcome === 'failed' || fields.message === '远程调用失败')))
        return;
      return { kind: rpc ? 'rpc' : 'http', operation: this.httpOperation(fields), status };
    } catch {
      // An incomplete or malformed candidate can still be an ordinary ERROR line.
    }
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
