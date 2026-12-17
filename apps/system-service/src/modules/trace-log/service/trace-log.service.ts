import type { TraceRankingForm, SlowRequestsForm } from '../form/trace-ranking.form';
import type { TraceMetric } from '../trace-log.types';
import { getConfig, ProjectException } from '@nest-cloud/sdk';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  TRACE_ID_PATTERN,
  TRACE_LOG_ERRORS,
  TRACE_LOG_JOB_PATTERN,
  TRACE_LOG_QUERY,
  TRACE_TIMESTAMP_PATTERN,
} from '../../../constants/trace-log.constants';
import type {
  LokiLogQuery,
  LokiStream,
  TraceLogErrorFilters,
  TraceLogErrorResult,
  TraceLogResult,
  TraceLogScope,
  TraceLogTimeRange,
} from '../trace-log.types';
import { TraceLogErrorUtil } from '../trace-log-error.util';
import { TraceLogUtil } from '../trace-log.util';

const PREVIEW_TEMPLATE =
  '{{ printf "%d\\n%.' + TRACE_LOG_QUERY.previewLength + 's" (len (__line__)) (__line__) }}';
const PREVIEW_STAGE = ' | line_format ' + JSON.stringify(PREVIEW_TEMPLATE);
const STRUCTURE_PAGE_SIZE = TRACE_LOG_QUERY.limit;
const NANOSECONDS_PER_MILLISECOND = 1_000_000n;
const ERROR_STAGE =
  ' | json event_kind="kind", event_status="status", event_outcome="outcome" | __error__ = ""' +
  ' | (event_outcome = "failed" or event_status =~ "[45][0-9]{2}")';

const HTTP_STAGE =
  ' | json event_kind="kind", verb="method", endpoint="name", elapsed="durationMs", event_context="context"' +
  ' | __error__ = "" | event_kind="http" | event_context!="GlobalExceptionFilter" | verb=~"[A-Z]{1,16}" | endpoint=~"/[^?#[:space:]]*" | elapsed >= 0 | __error__=""';
const SAMPLE_LIMIT = 10;
const metricKey = ({ metric }: TraceMetric) =>
  JSON.stringify([metric.service, metric.verb, metric.endpoint]);

@Injectable()
export class TraceLogService {
  sources(): { jobs: string[] } {
    const jobs = getConfig<string[]>('TraceLogJobs', [TRACE_LOG_QUERY.defaultJob], true, 'json');
    return { jobs: [...new Set(jobs)] };
  }

  private httpSelector(form: TraceRankingForm) {
    const job = this.resolveSource(form.job);
    return (
      this.getSelector(job, form.service ? 'service=' + JSON.stringify(form.service) : undefined) +
      HTTP_STAGE
    );
  }

  async ranking(form: TraceRankingForm) {
    const selector = this.httpSelector(form);
    const range = this.getTimeRange(form);
    if (!range) return { list: [] };
    // Loki range vectors use (start,end]. Align with query_range's [start,end).
    const time = String(BigInt(range.end) - 1n);
    const window =
      '[' + String((BigInt(range.end) - BigInt(range.start)) / NANOSECONDS_PER_MILLISECOND) + 'ms]';
    const group = ' by (service,verb,endpoint)';
    const counts = (filter: string) =>
      'sum' + group + '(count_over_time(' + selector + filter + window + '))';
    const durations = selector + ' | unwrap elapsed | __error__=""' + window;
    const queries = [
      counts(''),
      counts(' | elapsed >= ' + form.thresholdMs + ' | __error__=""'),
      'avg_over_time(' + durations + ')' + group,
      'quantile_over_time(0.95, ' + durations + ')' + group,
      'max_over_time(' + durations + ')' + group,
    ];
    const signal = AbortSignal.timeout(TRACE_LOG_QUERY.timeoutMs);
    const endpoint = this.getEndpoint();
    const [totals, ...metrics] = await Promise.all(
      queries.map((query) => this.readResults<TraceMetric>(endpoint, { query, time }, signal)),
    );
    const [slow, average, p95, maximum] = metrics.map(
      (rows) => new Map(rows.map((row) => [metricKey(row), Number(row.value[1])])),
    );
    const list = totals.map((row) => {
      const key = metricKey(row);
      const { service, verb: method, endpoint: route } = row.metric;
      return {
        service,
        method,
        route,
        count: Number(row.value[1]),
        slowCount: slow.get(key) ?? 0,
        averageMs: average.get(key) ?? 0,
        p95Ms: p95.get(key) ?? 0,
        maxMs: maximum.get(key) ?? 0,
      };
    });
    list.sort((a, b) => b.p95Ms - a.p95Ms || b.count - a.count || a.route.localeCompare(b.route));
    return { list };
  }

  async slow(form: SlowRequestsForm) {
    const selector = this.httpSelector(form);
    const range = this.getTimeRange(form);
    if (!range) return { list: [] };
    const query =
      selector +
      ' | verb=' +
      JSON.stringify(form.method) +
      ' | endpoint=' +
      JSON.stringify(form.route) +
      ' | elapsed >= ' +
      form.thresholdMs +
      ' | __error__="" | json event_status="status" | line_format "{{.trace_id}} {{.elapsed}} {{.event_status}}"';
    const streams = await this.readLoki(
      this.getEndpoint(),
      { ...range, query, limit: SAMPLE_LIMIT, direction: 'backward' },
      AbortSignal.timeout(TRACE_LOG_QUERY.timeoutMs),
    );
    const list = TraceLogUtil.toEntries(streams)
      .reverse()
      .flatMap(({ timestampNs, message }) => {
        const [traceId, elapsed, status] = message.split(' ');
        if (!TRACE_ID_PATTERN.test(traceId) || !Number.isFinite(Number(elapsed))) return [];
        return [
          { traceId, timestampNs, durationMs: Number(elapsed), status: Number(status) || null },
        ];
      });
    return { list };
  }

  async errors(filters: TraceLogErrorFilters = {}): Promise<TraceLogErrorResult> {
    const job = this.resolveSource(filters.job);
    const lookbackMs = (filters.rangeMinutes ?? TRACE_LOG_ERRORS.maxRangeMinutes) * 60_000;
    const range = this.getTimeRange(filters, lookbackMs);
    if (!range) return { list: [], truncated: false };
    const selector = this.getSelector(
      job,
      filters.service ? 'service=' + JSON.stringify(filters.service) : undefined,
    );
    const kind = filters.kind === 'log' ? 'queue' : filters.kind;
    const filter =
      ERROR_STAGE +
      (kind ? ' | event_kind = ' + JSON.stringify(kind) : '') +
      (filters.status ? ' | event_status = ' + JSON.stringify(String(filters.status)) : '');
    const streams = await this.readLoki(
      this.getEndpoint(),
      {
        ...range,
        query: selector + filter + PREVIEW_STAGE,
        limit: TRACE_LOG_ERRORS.candidates + 1,
        direction: 'backward',
      },
      AbortSignal.timeout(TRACE_LOG_QUERY.timeoutMs),
    );
    return TraceLogErrorUtil.summarize(streams, filters);
  }

  async query(
    traceId: string,
    structureBeforeNs?: string,
    scope: TraceLogScope = {},
  ): Promise<TraceLogResult> {
    const job = this.resolveSource(scope.job);
    const traceFilter = this.getTraceFilter(traceId);
    const range = this.getTimeRange(scope);
    if (!range) return { list: [], truncated: false };
    const endpoint = this.getEndpoint();
    const signal = AbortSignal.timeout(TRACE_LOG_QUERY.timeoutMs);
    const baseQuery = this.getSelector(job) + traceFilter;
    const structure = { ...range, query: baseQuery };
    if (structureBeforeNs !== undefined) {
      if (!TRACE_TIMESTAMP_PATTERN.test(structureBeforeNs)) {
        throw new ProjectException('链路分页游标无效', HttpStatus.BAD_REQUEST);
      }
      const cursor = BigInt(structureBeforeNs);
      if (cursor >= BigInt(range.end)) {
        throw new ProjectException('链路分页游标无效', HttpStatus.BAD_REQUEST);
      }
      if (cursor < BigInt(range.start)) return { list: [], truncated: false };
      // Loki's end timestamp is exclusive. Revisit the boundary nanosecond.
      return this.readStructure(endpoint, { ...structure, end: String(cursor + 1n) }, signal);
    }
    return this.readStructure(endpoint, structure, signal);
  }

  private async readStructure(
    endpoint: string,
    query: Omit<LokiLogQuery, 'limit' | 'direction'>,
    signal: AbortSignal,
  ): Promise<TraceLogResult> {
    const entries = TraceLogUtil.toPreviews(
      await this.readLoki(
        endpoint,
        {
          ...query,
          query: query.query + PREVIEW_STAGE,
          direction: 'backward',
          limit: STRUCTURE_PAGE_SIZE + 1,
        },
        signal,
      ),
    );
    if (entries.length <= STRUCTURE_PAGE_SIZE) return { list: entries, truncated: false };

    const boundary = entries[0].timestampNs;
    const list = entries.filter((entry) => entry.timestampNs !== boundary);
    if (!list.length) {
      throw new ProjectException('同一时间的链路节点过于集中，无法完整分页', HttpStatus.CONFLICT);
    }
    return { list, truncated: true, nextStructureBeforeNs: boundary };
  }

  async detail(
    traceId: string,
    entryId: string,
    scope: TraceLogScope = {},
  ): Promise<{ message: string }> {
    const job = this.resolveSource(scope.job);
    const traceFilter = this.getTraceFilter(traceId);
    const identity = TraceLogUtil.decodeEntryId(entryId);
    if (!identity) throw new ProjectException('日志标识无效', HttpStatus.BAD_REQUEST);

    const range = this.getTimeRange(scope);
    const timestamp = BigInt(identity.timestampNs);
    if (!range || timestamp < BigInt(range.start) || timestamp >= BigInt(range.end))
      throw new ProjectException('日志已超出查询范围', HttpStatus.NOT_FOUND);

    const streamSelector = this.getSelector(
      job,
      'service=' +
        JSON.stringify(identity.service) +
        ',instance=' +
        JSON.stringify(identity.instance),
    );
    const streams = await this.readLoki(
      this.getEndpoint(),
      {
        query: streamSelector + traceFilter,
        start: identity.timestampNs,
        end: String(timestamp + 1n),
        limit: TRACE_LOG_QUERY.detailCandidates + 1,
      },
      AbortSignal.timeout(TRACE_LOG_QUERY.timeoutMs),
    );
    const candidates = TraceLogUtil.toEntries(streams);
    const messages = new Set(
      candidates
        .filter(
          (entry) =>
            entry.timestampNs === identity.timestampNs &&
            TraceLogUtil.detailDigest(entry.message) === identity.digest,
        )
        .map((entry) => entry.message),
    );
    if (!messages.size) throw new ProjectException('该条日志已不可用', HttpStatus.NOT_FOUND);
    if (messages.size > 1 || candidates.length > TRACE_LOG_QUERY.detailCandidates) {
      throw new ProjectException('该时间点存在多条相近日志，无法确定原文', HttpStatus.CONFLICT);
    }
    const message = [...messages][0];
    if (Buffer.byteLength(message) > TRACE_LOG_QUERY.maxDetailBytes) {
      throw new ProjectException('该条原文超过大小上限', HttpStatus.PAYLOAD_TOO_LARGE);
    }
    return { message };
  }

  private getTimeRange(
    { startAtMs, endAtMs }: TraceLogTimeRange,
    lookbackMs: number = TRACE_LOG_QUERY.lookbackMs,
  ) {
    const now = Date.now();
    let startMs = Math.max(0, now - lookbackMs);
    let endMs = now;
    if (startAtMs !== undefined || endAtMs !== undefined) {
      if (
        startAtMs === undefined ||
        endAtMs === undefined ||
        !Number.isSafeInteger(startAtMs) ||
        !Number.isSafeInteger(endAtMs) ||
        startAtMs < 0 ||
        startAtMs >= endAtMs
      ) {
        throw new ProjectException('日期范围无效', HttpStatus.BAD_REQUEST);
      }
      startMs = startAtMs;
      endMs = Math.min(endAtMs, now);
    }
    if (startMs >= endMs) return;
    return {
      start: String(BigInt(startMs) * NANOSECONDS_PER_MILLISECOND),
      end: String(BigInt(endMs) * NANOSECONDS_PER_MILLISECOND),
    };
  }

  private getTraceFilter(traceId: string): string {
    if (!TRACE_ID_PATTERN.test(traceId)) {
      throw new ProjectException('traceId 必须是 32 位非全零十六进制字符', HttpStatus.BAD_REQUEST);
    }
    const id = traceId.toLowerCase();
    return ' | trace_id = "' + id + '"';
  }

  private resolveSource(requestedJob?: string): string {
    const { jobs } = this.sources();
    const job = requestedJob ?? jobs[0];
    if (!jobs.includes(job) || !TRACE_LOG_JOB_PATTERN.test(job)) {
      throw new ProjectException('日志来源未配置', HttpStatus.BAD_REQUEST);
    }
    return job;
  }

  private getSelector(job: string, matcher?: string): string {
    return (
      '{trace_format="json_v1",job=' + JSON.stringify(job) + (matcher ? ',' + matcher : '') + '}'
    );
  }

  private getEndpoint(): string {
    const endpoint = getConfig<string>('TraceLogLokiUrl', '');
    if (!endpoint)
      throw new ProjectException('集中日志查询尚未配置', HttpStatus.SERVICE_UNAVAILABLE);
    return endpoint;
  }

  private async readLoki(
    endpoint: string,
    query: LokiLogQuery,
    signal: AbortSignal,
  ): Promise<LokiStream[]> {
    return this.readResults<LokiStream>(
      endpoint,
      {
        query: query.query,
        start: query.start,
        end: query.end,
        direction: query.direction ?? 'forward',
        limit: String(query.limit),
      },
      signal,
    );
  }

  private async readResults<T>(
    endpoint: string,
    params: Record<string, string>,
    signal: AbortSignal,
  ): Promise<T[]> {
    const instant = 'time' in params;
    try {
      const url = new URL(endpoint);
      url.pathname =
        url.pathname.replace(/\/+$/, '') +
        (instant ? '/loki/api/v1/query' : '/loki/api/v1/query_range');
      url.search = new URLSearchParams(params).toString();
      const response = await fetch(url, { signal, redirect: 'error' });
      if (!response.ok || !response.body) throw new Error('Loki query failed');
      const payload = await this.readBoundedJson<T>(response.body);
      if (
        payload.status !== 'success' ||
        payload.data?.resultType !== (instant ? 'vector' : 'streams') ||
        !Array.isArray(payload.data.result)
      ) {
        throw new Error('Unexpected Loki query response');
      }
      return payload.data.result;
    } catch {
      throw new ProjectException('日志服务暂时不可用，请稍后重试', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private async readBoundedJson<T>(body: ReadableStream<Uint8Array>): Promise<{
    status: string;
    data?: { resultType: string; result: T[] };
  }> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const chunks: string[] = [];
    let bytes = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > TRACE_LOG_QUERY.maxResponseBytes) {
          await reader.cancel();
          throw new Error('Loki response too large');
        }
        chunks.push(decoder.decode(value, { stream: true }));
      }
    } finally {
      reader.releaseLock();
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(''));
  }
}
