import { getConfig, ProjectException } from '@nest-cloud/sdk';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  TRACE_ID_PATTERN,
  TRACE_LOG_ERRORS,
  TRACE_LOG_QUERY,
  TRACE_TIMESTAMP_PATTERN,
} from '../../../constants/trace-log.constants';
import type {
  LokiLogQuery,
  LokiStream,
  TraceLogErrorFilters,
  TraceLogErrorResult,
  TraceLogPreview,
  TraceLogResult,
  TraceLogTimeRange,
} from '../trace-log.types';
import { TraceLogErrorUtil } from '../trace-log-error.util';
import { TraceLogUtil } from '../trace-log.util';

const PREVIEW_TEMPLATE =
  '{{ printf "%d\\n%.' + TRACE_LOG_QUERY.previewLength + 's" (len (__line__)) (__line__) }}';
const PREVIEW_STAGE = ' | line_format ' + JSON.stringify(PREVIEW_TEMPLATE);
const GATEWAY_STAGE =
  ' |~ `^\\[[^\\]]+\\] [A-Z]+ +\\[traceId=[^\\]]+\\] \\[GatewayProxyService\\] `';
const OUTCOME_STAGE =
  ' |~ `^\\[[^\\]]+\\] [A-Z]+ +\\[traceId=[^\\]]+\\] \\[(SystemRequestLog|ServiceRequestLog|GlobalExceptionFilter)\\] `';
const STRUCTURE_STAGE =
  ' |~ `^\\[[^\\]]+\\] [A-Z]+ +\\[traceId=[^\\]]+\\] \\[((TraceMethod|BullMQTrace|GatewayProxyService|SystemRequestLog|ServiceRequestLog|HttpAccess)\\] |RemoteClientBase\\] .*("traceMethodRpc":true|"outcome":"(succeeded|failed)"))`';
const STRUCTURE_PAGE_SIZE = TRACE_LOG_QUERY.limit - 2 * TRACE_LOG_QUERY.keyLimit;
const NANOSECONDS_PER_MILLISECOND = 1_000_000n;
const ERROR_TRACE_STAGE = ' | trace_id =~ "[a-fA-F0-9]{32}"';
const ERROR_TRACE_PREFIX = '\\[traceId=[a-fA-F0-9]{32}( spanId=[a-fA-F0-9]{16})?\\]';
const statusMatcher = (status: string) =>
  '"status"[[:space:]]*:[[:space:]]*' + status + '[[:space:]]*[,}]';
const ERROR_HTTP_STATUS = statusMatcher('[45][0-9]{2}');
const ERROR_OUTCOME = '"outcome"[[:space:]]*:[[:space:]]*"failed"';
const ERROR_RPC_MESSAGE = '"message"[[:space:]]*:[[:space:]]*"远程调用失败"';
const HTTP_LOGGERS =
  '(GatewayProxyService|SystemRequestLog|ServiceRequestLog|HttpAccess|GlobalExceptionFilter)';
const ERROR_KIND_LOGGERS = { http: HTTP_LOGGERS, rpc: 'RemoteClientBase', method: 'TraceMethod' };
const ERROR_LOG_STAGE =
  ' |~ `^\\[[^\\]]+\\] (ERROR[[:space:]]+' +
  ERROR_TRACE_PREFIX +
  '|[A-Z]+[[:space:]]+' +
  ERROR_TRACE_PREFIX +
  '[[:space:]]+\\[(' +
  HTTP_LOGGERS +
  '\\] .*' +
  ERROR_HTTP_STATUS +
  '|(TraceMethod|BullMQTrace)\\] .*' +
  ERROR_OUTCOME +
  '|RemoteClientBase\\] .*(' +
  ERROR_HTTP_STATUS +
  '|' +
  ERROR_OUTCOME +
  '|' +
  ERROR_RPC_MESSAGE +
  ')))`';
const ERROR_PREVIEW_STAGE =
  ' | line_format ' +
  JSON.stringify(`{{ printf "%.${TRACE_LOG_ERRORS.previewLength}s" (__line__) }}`);

function errorFilterStage({ kind, status }: TraceLogErrorFilters): string {
  // A malformed structured ERROR may still be generic. Keep its candidates for classification.
  const logger = kind && kind !== 'log' ? ERROR_KIND_LOGGERS[kind] : undefined;
  const kindStage = logger
    ? ` |~ \`^\\[[^\\]]+\\] [A-Z]+[[:space:]]+${ERROR_TRACE_PREFIX}[[:space:]]+\\[${logger}\\]\``
    : '';
  const statusStage = Number.isInteger(status) ? ' |~ `' + statusMatcher(String(status)) + '`' : '';
  return kindStage + statusStage;
}

@Injectable()
export class TraceLogService {
  async errors(filters: TraceLogErrorFilters = {}): Promise<TraceLogErrorResult> {
    const lookbackMs = (filters.rangeMinutes ?? TRACE_LOG_ERRORS.maxRangeMinutes) * 60_000;
    const range = this.getTimeRange(filters, lookbackMs);
    if (!range) return { list: [], truncated: false };
    const selector = this.getSelector(
      filters.service ? 'service=' + JSON.stringify(filters.service) : undefined,
    );
    const streams = await this.readLoki(
      this.getEndpoint(),
      {
        ...range,
        query:
          selector +
          ERROR_TRACE_STAGE +
          ERROR_LOG_STAGE +
          errorFilterStage(filters) +
          ERROR_PREVIEW_STAGE,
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
    timeRange: TraceLogTimeRange = {},
  ): Promise<TraceLogResult> {
    const traceFilter = this.getTraceFilter(traceId);
    const range = this.getTimeRange(timeRange);
    if (!range) return { list: [], truncated: false };
    const endpoint = this.getEndpoint();
    const signal = AbortSignal.timeout(TRACE_LOG_QUERY.timeoutMs);
    const structure = { ...range, query: this.getSelector() + traceFilter + STRUCTURE_STAGE };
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
    const primary = TraceLogUtil.toPreviews(
      await this.readLoki(
        endpoint,
        {
          ...range,
          query: this.getSelector() + traceFilter + PREVIEW_STAGE,
          limit: TRACE_LOG_QUERY.limit + 1,
        },
        signal,
      ),
    );
    if (primary.length <= TRACE_LOG_QUERY.limit) return { list: primary, truncated: false };

    // Preserve bounded sets of structural records before ordinary log rows.
    const [gateway, outcomes, structural] = await Promise.all([
      this.readLoki(
        endpoint,
        {
          ...range,
          query:
            this.getSelector('service="gateway-service"') +
            traceFilter +
            GATEWAY_STAGE +
            PREVIEW_STAGE,
          limit: TRACE_LOG_QUERY.keyLimit,
        },
        signal,
      ),
      this.readLoki(
        endpoint,
        {
          ...range,
          query:
            this.getSelector('service!="gateway-service"') +
            traceFilter +
            OUTCOME_STAGE +
            PREVIEW_STAGE,
          limit: TRACE_LOG_QUERY.keyLimit,
          direction: 'backward',
        },
        signal,
      ),
      this.readStructure(endpoint, structure, signal),
    ]);
    const selected = new Map<string, TraceLogPreview>();
    for (const entry of [
      ...TraceLogUtil.toPreviews(gateway),
      ...TraceLogUtil.toPreviews(outcomes),
      ...structural.list,
      ...primary,
    ]) {
      if (selected.size === TRACE_LOG_QUERY.limit) break;
      selected.set(entry.entryId, entry);
    }
    return {
      list: [...selected.values()].sort(TraceLogUtil.compareEntries),
      truncated: true,
      ...(structural.nextStructureBeforeNs && {
        nextStructureBeforeNs: structural.nextStructureBeforeNs,
      }),
    };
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
    timeRange: TraceLogTimeRange = {},
  ): Promise<{ message: string }> {
    const traceFilter = this.getTraceFilter(traceId);
    const identity = TraceLogUtil.decodeEntryId(entryId);
    if (!identity) throw new ProjectException('日志标识无效', HttpStatus.BAD_REQUEST);

    const range = this.getTimeRange(timeRange);
    const timestamp = BigInt(identity.timestampNs);
    if (!range || timestamp < BigInt(range.start) || timestamp >= BigInt(range.end))
      throw new ProjectException('日志已超出查询范围', HttpStatus.NOT_FOUND);

    const streamSelector = this.getSelector(
      `service=${JSON.stringify(identity.service)},instance=${JSON.stringify(identity.instance)}`,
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
    return ' | trace_id = "' + traceId.toLowerCase() + '"';
  }

  private getSelector(matcher?: string): string {
    const job = getConfig<string>('TraceLogLokiJob', TRACE_LOG_QUERY.defaultJob);
    return '{job=' + JSON.stringify(job) + (matcher ? ',' + matcher : '') + '}';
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
    try {
      const url = new URL(endpoint);
      url.pathname = url.pathname.replace(/\/+$/, '') + '/loki/api/v1/query_range';
      url.search = new URLSearchParams({
        query: query.query,
        start: query.start,
        end: query.end,
        direction: query.direction ?? 'forward',
        limit: String(query.limit),
      }).toString();
      const response = await fetch(url, { signal, redirect: 'error' });
      if (!response.ok || !response.body) throw new Error('Loki query failed');
      const payload = await this.readBoundedJson(response.body);
      if (
        payload.status !== 'success' ||
        payload.data?.resultType !== 'streams' ||
        !Array.isArray(payload.data.result)
      ) {
        throw new Error('Unexpected Loki query response');
      }
      return payload.data.result;
    } catch {
      throw new ProjectException('日志服务暂时不可用，请稍后重试', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private async readBoundedJson(body: ReadableStream<Uint8Array>): Promise<{
    status: string;
    data?: { resultType: string; result: LokiStream[] };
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
