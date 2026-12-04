import { getConfig } from '@nest-cloud/sdk';
import { ValidationPipe } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TraceLogErrorsForm } from '@/modules/trace-log/form/trace-log-errors.form';
import { TraceLogDetailForm } from '@/modules/trace-log/form/trace-log-detail.form';
import { TraceLogQueryForm } from '@/modules/trace-log/form/trace-log-query.form';
import { TraceLogService } from '@/modules/trace-log/service/trace-log.service';
import type { LokiStream } from '@/modules/trace-log/trace-log.types';

vi.mock('@nest-cloud/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@nest-cloud/sdk')>()),
  getConfig: vi.fn(),
}));

const traceId = '4f87fad557e6318744b192840b474a4c';
const project = (message: string) =>
  Buffer.byteLength(message) + '\n' + Array.from(message).slice(0, 1200).join('');
const streams = (result: LokiStream[]) =>
  Response.json({ status: 'success', data: { resultType: 'streams', result } });
const dayMs = 86_400_000;
const toNs = (ms: number) => BigInt(ms) * 1_000_000n;

describe('TraceLogService', () => {
  beforeEach(() => {
    vi.mocked(getConfig).mockImplementation((key, fallback) =>
      key === 'TraceLogLokiUrl' ? 'http://loki:3100' : fallback,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('lists the newest qualifying error per trace without exposing log content', async () => {
    const methodTraceId = 'a'.repeat(32);
    const rpcTraceId = 'b'.repeat(32);
    const levelTraceId = 'c'.repeat(32);
    const successfulTraceId = 'd'.repeat(32);
    const prefix = (id: string, context: string, level = 'INFO') =>
      `[2026-12-03 11:01:00] ${level} [traceId=${id} spanId=1111111111111111] [${context}] `;
    const entry = (index: number, message: string): LokiStream['values'][number] => [
      String(1795269821000000000n + BigInt(index)),
      Array.from(message).slice(0, 1200).join(''),
    ];
    const queryLoki = vi.fn(async () =>
      streams([
        {
          stream: { service: 'gateway-service' },
          values: [
            entry(
              5,
              prefix(traceId.toUpperCase(), 'GatewayProxyService') +
                JSON.stringify({
                  method: 'GET',
                  path: '/api/items/:id?token=PRIVATE_QUERY',
                  status: 502,
                  httpDetails: { responseBody: { value: 'PRIVATE_BODY'.repeat(200) } },
                }),
            ),
            entry(1, prefix(traceId, 'GatewayProxyService') + '{"status":401}'),
            entry(8, prefix('0'.repeat(32), 'GatewayProxyService', 'ERROR') + 'invalid trace'),
            entry(
              9,
              prefix(successfulTraceId, 'GatewayProxyService') +
                '{"status":200,"httpDetails":{"responseBody":{"value":{"status":500}}}}',
            ),
            entry(10, '[2026-12-03 11:01:00] ERROR [NoTrace] omitted'),
          ],
        },
        {
          stream: { service: 'middleware-service' },
          values: [
            entry(
              6,
              prefix(methodTraceId, 'TraceMethod') +
                '{"kind":"method","name":"FileService.getDetail","outcome":"failed","methodDetails":{"input":{"value":"PRIVATE_PARAM"}}}',
            ),
            entry(
              4,
              prefix(rpcTraceId, 'RemoteClientBase', 'WARN') +
                '{"method":"GET","route":"/file/detail","message":"远程调用失败"}',
            ),
            entry(7, prefix(levelTraceId, 'CustomLogger', 'ERROR') + 'PRIVATE_ERROR\nSTACK'),
          ],
        },
      ]),
    );
    vi.stubGlobal('fetch', queryLoki);

    const result = await new TraceLogService().errors();
    expect(result).toEqual({
      list: [
        {
          traceId: levelTraceId,
          timestampNs: '1795269821000000007',
          service: 'middleware-service',
          kind: 'log',
        },
        {
          traceId: methodTraceId,
          timestampNs: '1795269821000000006',
          service: 'middleware-service',
          kind: 'method',
          operation: 'FileService.getDetail',
        },
        {
          traceId,
          timestampNs: '1795269821000000005',
          service: 'gateway-service',
          kind: 'http',
          operation: 'GET /api/items/:id',
          status: 502,
        },
        {
          traceId: rpcTraceId,
          timestampNs: '1795269821000000004',
          service: 'middleware-service',
          kind: 'rpc',
          operation: 'GET /file/detail',
        },
      ],
      truncated: false,
    });
    expect(JSON.stringify(result)).not.toContain('PRIVATE_');

    const request = vi.mocked(fetch).mock.calls[0][0] as URL;
    const { searchParams } = request;
    expect(request.pathname).toBe('/loki/api/v1/query_range');
    expect(searchParams.get('query')).toContain('{job="solacloud-local"} | trace_id =~');
    expect(searchParams.get('query')).toContain('RemoteClientBase');
    expect(searchParams.get('query')).toContain('line_format');
    expect(searchParams.get('direction')).toBe('backward');
    expect(searchParams.get('limit')).toBe('501');
    expect(BigInt(searchParams.get('end')!) - BigInt(searchParams.get('start')!)).toBe(
      86400000000000n,
    );
  });

  it.each([51, 501])(
    'flags truncation when the %i candidate rows exceed a list bound',
    async (count) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          streams([
            {
              stream: { service: 'rag-service' },
              values: Array.from({ length: count }, (_, index) => {
                const id = (count === 501 ? 1 : index + 1).toString(16).padStart(32, '0');
                return [
                  String(1795269821000000000n + BigInt(index)),
                  `[time] ERROR [traceId=${id}] [Trace] error`,
                ];
              }),
            },
          ]),
        ),
      );
      const result = await new TraceLogService().errors();
      expect(result.truncated).toBe(true);
      expect(result.list).toHaveLength(count === 501 ? 1 : 50);
    },
  );

  it('applies error filters before selecting the newest representative for each trace', async () => {
    const entry = (
      index: number,
      logger: string,
      fields: Record<string, unknown>,
    ): LokiStream['values'][number] => [
      String(1795269821000000000n + BigInt(index)),
      `[time] ERROR [traceId=${traceId}] [${logger}] ${JSON.stringify(fields)}`,
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        streams([
          {
            stream: { service: 'system-service' },
            values: [
              entry(4, 'ServiceRequestLog', { method: 'GET', path: '/files', status: 500 }),
              entry(3, 'RemoteClientBase', { method: 'GET', route: '/files', status: 404 }),
              entry(1, 'ServiceRequestLog', { method: 'GET', path: '/files', status: 404 }),
            ],
          },
          {
            stream: { service: 'gateway-service' },
            values: [
              entry(5, 'GatewayProxyService', { method: 'GET', path: '/files', status: 404 }),
            ],
          },
        ]),
      ),
    );

    const result = await new TraceLogService().errors({
      service: 'system-service',
      kind: 'http',
      status: 404,
      rangeMinutes: 15,
    });
    expect(result).toEqual({
      list: [
        {
          traceId,
          timestampNs: '1795269821000000001',
          service: 'system-service',
          kind: 'http',
          operation: 'GET /files',
          status: 404,
        },
      ],
      truncated: false,
    });
    const request = vi.mocked(fetch).mock.calls[0][0] as URL;
    const { searchParams } = request;
    const parts = searchParams.get('query')!.split(' |~ ');
    expect(parts[0]).toContain('{job="solacloud-local",service="system-service"}');
    expect(parts[2]).toContain('SystemRequestLog');
    expect(parts[2]).not.toContain('RemoteClientBase');
    expect(parts[3]).toContain('404');
    expect(BigInt(searchParams.get('end')!) - BigInt(searchParams.get('start')!)).toBe(
      900000000000n,
    );
  });

  it('preserves generic ERROR entries emitted from structured loggers when filtering by log kind', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        streams([
          {
            stream: { service: 'rag-service' },
            values: [
              [
                '1795269821000000004',
                `[time] ERROR [traceId=${traceId}] [RemoteClientBase] {"outcome":"failed"}`,
              ],
              [
                '1795269821000000003',
                `[time] ERROR [traceId=${traceId}] [RemoteClientBase] plain error`,
              ],
            ],
          },
        ]),
      ),
    );
    const result = await new TraceLogService().errors({ kind: 'log' });
    expect(result.list).toEqual([
      { traceId, timestampNs: '1795269821000000003', service: 'rag-service', kind: 'log' },
    ]);
    const request = vi.mocked(fetch).mock.calls[0][0] as URL;
    expect(request.searchParams.get('query')!.split(' |~ ')).toHaveLength(2);
  });

  it('lists failed BullMQ attempts as generic errors without exposing job data', async () => {
    const timestampNs = '1795269821000000010';
    const failed =
      `[time] INFO [traceId=${traceId} spanId=1111111111111111] [BullMQTrace] ` +
      JSON.stringify({
        kind: 'queue',
        phase: 'process',
        name: 'generateReport',
        queue: 'reports',
        jobId: '42',
        attempt: 1,
        outcome: 'failed',
      });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        streams([{ stream: { service: 'report-service' }, values: [[timestampNs, failed]] }]),
      ),
    );
    await expect(new TraceLogService().errors({ kind: 'log' })).resolves.toEqual({
      list: [{ traceId, timestampNs, service: 'report-service', kind: 'log' }],
      truncated: false,
    });
    const requestUrl = vi.mocked(fetch).mock.calls[0][0] as URL;
    expect(requestUrl.searchParams.get('query')).toContain('(TraceMethod|BullMQTrace)');
  });

  it('converts filter query strings and rejects bad values with the application validation pipe', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });
    const metadata = { type: 'query' as const, metatype: TraceLogErrorsForm };
    await expect(
      pipe.transform(
        { service: 'system-service', kind: 'http', status: '503', rangeMinutes: '120' },
        metadata,
      ),
    ).resolves.toMatchObject({
      service: 'system-service',
      kind: 'http',
      status: 503,
      rangeMinutes: 120,
    });
    for (const filters of [
      { service: 'app" |~ ".*"' },
      { kind: 'other' },
      { status: '600' },
      { rangeMinutes: '1441' },
      { rangeMinutes: '30.5' },
      { rangeMinutes: ['15', '30'] },
    ]) {
      await expect(pipe.transform(filters, metadata)).rejects.toThrow('Bad Request');
    }
  });

  it('validates Unix millisecond query fields consistently on all three routes', async () => {
    const pipe = new ValidationPipe({
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });
    for (const metatype of [TraceLogErrorsForm, TraceLogQueryForm, TraceLogDetailForm]) {
      const metadata = { type: 'query' as const, metatype };
      const query = { traceId, entryId: 'example', startAtMs: '0', endAtMs: '1450000000000' };
      await expect(pipe.transform(query, metadata)).resolves.toMatchObject({
        startAtMs: 0,
        endAtMs: 1450000000000,
      });
      for (const badValue of ['', '1e4', '1.5', '-1', ['0', '100']]) {
        await expect(pipe.transform({ ...query, startAtMs: badValue }, metadata)).rejects.toThrow(
          'Bad Request',
        );
      }
    }
  });

  it('uses the exact historical window for errors, trace pages and raw entry lookups', async () => {
    const startAtMs = Date.now() - 7 * dayMs;
    const endAtMs = startAtMs + dayMs;
    const timeRange = { startAtMs, endAtMs };
    const timestampNs = String(toNs(endAtMs - 1));
    const original = '[time] ERROR [traceId=' + traceId + '] [Trace] sample';
    const stream = { service: 'system-service', instance: 'system-service-127.0.0.1-3200' };
    const readLoki = vi
      .fn()
      .mockResolvedValueOnce(streams([{ stream, values: [[timestampNs, original]] }]))
      .mockResolvedValueOnce(streams([{ stream, values: [[timestampNs, project(original)]] }]))
      .mockResolvedValueOnce(streams([]))
      .mockResolvedValueOnce(streams([{ stream, values: [[timestampNs, original]] }]));
    vi.stubGlobal('fetch', readLoki);
    const service = new TraceLogService();
    expect((await service.errors({ ...timeRange, rangeMinutes: 15 })).list).toMatchObject([
      { traceId },
    ]);
    const [entry] = (await service.query(traceId, undefined, timeRange)).list;
    await service.query(traceId, timestampNs, timeRange);
    await expect(service.detail(traceId, entry.entryId, timeRange)).resolves.toEqual({
      message: original,
    });
    const ranges = (readLoki.mock.calls as [URL][]).map(([url]) => ({
      start: url.searchParams.get('start'),
      end: url.searchParams.get('end'),
    }));
    const originalRange = { start: String(toNs(startAtMs)), end: String(toNs(endAtMs)) };
    const nextNanosecond = String(BigInt(timestampNs) + 1n);
    expect(ranges).toEqual([
      originalRange,
      originalRange,
      { ...originalRange, end: nextNanosecond },
      { start: timestampNs, end: nextNanosecond },
    ]);

    await expect(service.detail(traceId, entry.entryId)).rejects.toThrow('日志已超出查询范围');
    await expect(
      service.detail(traceId, entry.entryId, { ...timeRange, endAtMs: endAtMs - 1 }),
    ).rejects.toThrow('日志已超出查询范围');
    await expect(service.query(traceId, String(toNs(endAtMs)), timeRange)).rejects.toThrow(
      '链路分页游标无效',
    );
    expect(readLoki).toHaveBeenCalledTimes(4);
  });

  it('clamps requested end to now and returns empty windows without querying for future-only dates', async () => {
    const now = Date.now();
    const readLoki = vi.fn().mockResolvedValueOnce(streams([]));
    vi.stubGlobal('fetch', readLoki);
    const service = new TraceLogService();
    await expect(service.errors({ startAtMs: now - dayMs, endAtMs: now + dayMs })).resolves.toEqual(
      { list: [], truncated: false },
    );
    const end = BigInt((readLoki.mock.calls[0][0] as URL).searchParams.get('end')!);
    expect(end).toBeGreaterThanOrEqual(toNs(now));
    expect(end).toBeLessThanOrEqual(toNs(Date.now()));
    const future = { startAtMs: now + dayMs, endAtMs: now + 2 * dayMs };
    await expect(service.errors(future)).resolves.toEqual({ list: [], truncated: false });
    await expect(service.query(traceId, undefined, future)).resolves.toEqual({
      list: [],
      truncated: false,
    });
    expect(readLoki).toHaveBeenCalledTimes(1);
  });

  it.each([
    { startAtMs: 1 },
    { endAtMs: 1 },
    { startAtMs: 5, endAtMs: 5 },
    { startAtMs: 6, endAtMs: 5 },
    { startAtMs: -1, endAtMs: 5 },
    { startAtMs: 1, endAtMs: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects an invalid date range %j before contacting Loki', async (timeRange) => {
    const readLoki = vi.fn();
    vi.stubGlobal('fetch', readLoki);
    const service = new TraceLogService();
    await expect(service.errors(timeRange)).rejects.toThrow('日期范围无效');
    await expect(service.query(traceId, undefined, timeRange)).rejects.toThrow('日期范围无效');
    expect(readLoki).not.toHaveBeenCalled();
  });

  it('merges Loki streams by nanosecond timestamp and returns the emitting instance addresses', async () => {
    const queryLoki = vi.fn(async () =>
      Response.json({
        status: 'success',
        data: {
          resultType: 'streams',
          result: [
            {
              stream: { service: 'gateway-service', instance: 'gateway-service-127.0.0.1-3100' },
              values: [
                ['1795269821000000002', project('[2026-11-21 22:03:41] INFO  upstream complete')],
              ],
            },
            {
              stream: {
                service: 'system-service',
                instance: 'system-service-::1-3201',
                instance_address: '[fd00::1]:3201',
              },
              values: [['1795269821000000001', project('request handled'), { level: 'ERROR' }]],
            },
          ],
        },
      }),
    );
    vi.stubGlobal('fetch', queryLoki);

    const result = await new TraceLogService().query(traceId.toUpperCase());

    expect(queryLoki).toHaveBeenCalledTimes(1);
    const [url] = vi.mocked(fetch).mock.calls[0];
    expect((url as URL).searchParams.get('query')).toContain(
      `{job="solacloud-local"} | trace_id = "${traceId}" | line_format `,
    );
    expect(result).toMatchObject({
      list: [
        { service: 'system-service', instanceAddress: '[fd00::1]:3201', level: 'ERROR' },
        { service: 'gateway-service', instanceAddress: '127.0.0.1:3100', level: 'INFO' },
      ],
      truncated: false,
    });
  });

  it('reserves HTTP, marked RPC, method and BullMQ completion rows when ordinary logs exceed the limit', async () => {
    const selection = { service: 'system-service', instance: 'system-service-127.0.0.1-3201' };
    const base = toNs(Date.now() - 5000);
    const ordinary: LokiStream = {
      stream: selection,
      values: Array.from({ length: 501 }, (_, index) => [
        String(base + BigInt(index)),
        project('log ' + index),
      ]),
    };
    const gateway: LokiStream = {
      stream: { service: 'gateway-service', instance: 'gateway-service-127.0.0.1-3100' },
      values: [[String(base + 502n), project('gateway completion')]],
    };
    const completion: LokiStream = {
      stream: selection,
      values: [[String(base + 501n), project('system completion')]],
    };
    const queuePrefix = `[time] INFO [traceId=${traceId} spanId=1111111111111111] [BullMQTrace] `;
    const enqueue =
      queuePrefix +
      JSON.stringify({
        kind: 'queue',
        phase: 'enqueue',
        name: 'generateReport',
        queue: 'reports',
        jobId: '42',
        parentSpanId: '2222222222222222',
        durationMs: 2,
        outcome: 'succeeded',
      });
    const process =
      queuePrefix.replace('1111111111111111', '3333333333333333') +
      JSON.stringify({
        kind: 'queue',
        phase: 'process',
        name: 'generateReport',
        queue: 'reports',
        jobId: '42',
        attempt: 1,
        parentSpanId: '1111111111111111',
        durationMs: 15,
        outcome: 'succeeded',
      });
    const workerTimestampNs = String(base + 506n);
    const structural: LokiStream = {
      stream: selection,
      values: [
        [String(base + 503n), project('method completion')],
        [String(base + 504n), project('marked RPC completion')],
        [String(base + 505n), project(enqueue)],
        [workerTimestampNs, project(process)],
      ],
    };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(streams([ordinary]))
        .mockResolvedValueOnce(streams([gateway]))
        .mockResolvedValueOnce(streams([completion]))
        .mockResolvedValueOnce(streams([structural]))
        .mockResolvedValueOnce(
          streams([{ stream: selection, values: [[workerTimestampNs, process]] }]),
        ),
    );

    const service = new TraceLogService();
    const result = await service.query(traceId);
    expect(result.truncated).toBe(true);
    expect(result.list).toHaveLength(500);
    const [structureQuery] = vi.mocked(fetch).mock.calls[3];
    expect((structureQuery as URL).searchParams.get('query')).toContain('TraceMethod');
    expect((structureQuery as URL).searchParams.get('query')).toContain('BullMQTrace');
    expect((structureQuery as URL).searchParams.get('query')).toContain('ServiceRequestLog');
    expect((structureQuery as URL).searchParams.get('query')).toContain('"traceMethodRpc":true');
    expect((structureQuery as URL).searchParams.get('query')).toContain(
      '"outcome":"(succeeded|failed)"',
    );
    expect(result.list.slice(-6).map((row) => row.message)).toEqual([
      'system completion',
      'gateway completion',
      'method completion',
      'marked RPC completion',
      enqueue,
      process,
    ]);
    await expect(service.detail(traceId, result.list.at(-1)!.entryId)).resolves.toEqual({
      message: process,
    });
  });

  it('reserves method metadata in preview and loads projections only in log detail', async () => {
    const service = new TraceLogService();
    const timestamp = String(Date.now() - 2000) + '000003';
    const prefix = `[2026-12-03 12:00:00] INFO [traceId=${traceId} spanId=1111111111111111] [TraceMethod] `;
    const metadata = {
      kind: 'method',
      name: 'FileService.getDetail',
      parentSpanId: '2222222222222222',
      outcome: 'succeeded',
    };
    const original =
      prefix +
      JSON.stringify({
        ...metadata,
        methodDetails: {
          input: {
            state: 'captured',
            value: { id: 7, httpDetails: { sample: '中'.repeat(1300) } },
          },
        },
      });
    const stream = { service: 'middleware-service', instance: 'middleware-service-127.0.0.1-3300' };
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(streams([{ stream, values: [[timestamp, project(original)]] }]))
        .mockResolvedValueOnce(streams([{ stream, values: [[timestamp, original]] }])),
    );
    const preview = (await service.query(traceId)).list[0];
    expect(preview.message).toBe(prefix + JSON.stringify(metadata));
    await expect(service.detail(traceId, preview.entryId)).resolves.toEqual({ message: original });
  });

  it('continues fetching structural entries from the boundary timestamp without a total row cap', async () => {
    const base = BigInt(Date.now() - 2000) * 1000000n;
    const cursor = String(base + 1000n);
    const boundary = String(base + 2n);
    const stream = { service: 'rag-service', instance: 'rag-service-127.0.0.1-3400' };
    const first: LokiStream['values'] = [
      [boundary, project('boundary one')],
      [boundary, project('boundary two')],
      ...Array.from({ length: 371 }, (_, index): LokiStream['values'][number] => [
        String(base + BigInt(index + 3)),
        project('method ' + index),
      ]),
    ];
    const queryLoki = vi
      .fn()
      .mockResolvedValueOnce(streams([{ stream, values: first }]))
      .mockResolvedValueOnce(streams([{ stream, values: first.slice(0, 2) }]));
    vi.stubGlobal('fetch', queryLoki);

    const service = new TraceLogService();
    const page = await service.query(traceId, cursor);
    expect(page.nextStructureBeforeNs).toBe(boundary);
    expect(page.list).toHaveLength(371);
    const last = await service.query(traceId, page.nextStructureBeforeNs);
    expect(last.list.map(({ message }) => message)).toEqual(['boundary one', 'boundary two']);
    expect(last.nextStructureBeforeNs).toBeUndefined();
    const [nextRequest] = queryLoki.mock.calls[1];
    expect((nextRequest as URL).searchParams.get('end')).toBe(String(BigInt(boundary) + 1n));
    expect((nextRequest as URL).searchParams.get('query')).toContain('BullMQTrace');
  });

  it('looks up one original from its trace, stream and timestamp using a Unicode-safe projection', async () => {
    const service = new TraceLogService();
    const timestamp = String(Date.now() - 2000) + '000003';
    const original = '多行⭐\n' + '𐐷'.repeat(1300) + '\nstack';
    const stream = { service: 'system-service', instance: 'system-service-127.0.0.1-3200' };
    const fetchLoki = vi
      .fn()
      .mockResolvedValueOnce(streams([{ stream, values: [[timestamp, project(original)]] }]))
      .mockResolvedValueOnce(streams([{ stream, values: [[timestamp, original]] }]));
    vi.stubGlobal('fetch', fetchLoki);
    const preview = (await service.query(traceId)).list[0];
    expect(preview.message).not.toContain('stack');
    await expect(service.detail(traceId, preview.entryId)).resolves.toEqual({ message: original });
    const url = fetchLoki.mock.calls[1][0] as URL;
    expect(url.searchParams.get('start')).toBe(timestamp);
    expect(url.searchParams.get('query')).toContain(`instance="${stream.instance}"`);
  });

  it.each(['0'.repeat(32), `${traceId}\n`, 'traceId" |~ ".*"'])(
    'rejects invalid traceId before querying Loki',
    async (invalidTraceId) => {
      const queryLoki = vi.fn();
      vi.stubGlobal('fetch', queryLoki);
      await expect(new TraceLogService().query(invalidTraceId)).rejects.toThrow('traceId');
      expect(queryLoki).not.toHaveBeenCalled();
    },
  );
});
