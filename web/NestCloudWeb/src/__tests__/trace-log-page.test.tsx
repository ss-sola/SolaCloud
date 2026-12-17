import { Blob as NodeBlob } from 'node:buffer';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, onTestFinished, vi } from 'vitest';
import { TraceLogApi } from '../modules/system/api/traceLogApi';
import { TraceLogPage } from '../modules/system/pages/TraceLogPage';

it('opens with recent errors and supports opening a listed trace or searching by ID', async () => {
  const listedId = 'a'.repeat(32);
  const manualId = 'b'.repeat(32);
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
  const range = { startDate: today, endDate: today };
  const sources = vi.spyOn(TraceLogApi, 'sources').mockResolvedValue({
    jobs: ['solacloud-local'],
  });
  const errors = vi.spyOn(TraceLogApi, 'errors').mockResolvedValue({
    list: [
      {
        traceId: listedId,
        timestampNs: '1795269821000000000',
        service: 'rag-service',
        kind: 'http',
        status: 500,
      },
    ],
    truncated: false,
  });
  const query = vi.spyOn(TraceLogApi, 'query').mockResolvedValue({
    list: [],
    truncated: false,
    incompleteStructure: false,
  });
  onTestFinished(() => {
    sources.mockRestore();
    errors.mockRestore();
    query.mockRestore();
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogPage />
    </QueryClientProvider>,
  );

  await screen.findByRole('button', { name: `查看链路 ${listedId}` });
  expect(screen.queryByRole('button', { name: '导出链路' })).not.toBeInTheDocument();
  expect(query).not.toHaveBeenCalled();
  expect(errors).toHaveBeenCalledWith({ kind: 'http' }, expect.any(AbortSignal));
  await user.type(screen.getByLabelText('服务名或 traceId'), 'rag-service');
  expect(screen.queryByLabelText('错误类型')).not.toBeInTheDocument();
  await user.type(screen.getByLabelText('HTTP 状态码'), '500');
  await user.click(screen.getByRole('button', { name: '日期范围' }));
  const calendar = within(screen.getByRole('dialog', { name: '选择日期范围' }));
  await user.click(calendar.getByRole('button', { name: today }));
  await user.click(calendar.getByRole('button', { name: today }));
  await user.click(screen.getByRole('button', { name: '查询' }));
  expect(errors).toHaveBeenLastCalledWith(
    { service: 'rag-service', kind: 'http', status: 500, ...range },
    expect.any(AbortSignal),
  );
  expect(await screen.findByRole('button', { name: `查看链路 ${listedId}` })).toBeVisible();
  await user.click(screen.getByRole('button', { name: `查看链路 ${listedId}` }));
  expect(query).toHaveBeenCalledWith(listedId, range);
  expect(await screen.findByText('所选日期内未找到匹配日志')).toBeVisible();
  expect(screen.queryByRole('button', { name: '导出链路' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: `查看链路 ${listedId}` })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '返回错误链路' }));
  expect(await screen.findByRole('button', { name: `查看链路 ${listedId}` })).toBeVisible();
  expect(screen.getByLabelText('服务名或 traceId')).toHaveValue('rag-service');
  await user.click(screen.getByRole('button', { name: '查询' }));
  expect(errors).toHaveBeenLastCalledWith(
    { service: 'rag-service', kind: 'http', status: 500, ...range },
    expect.any(AbortSignal),
  );
  await user.click(screen.getByRole('button', { name: '重置' }));
  expect(errors).toHaveBeenLastCalledWith({ kind: 'http' }, expect.any(AbortSignal));
  await user.type(screen.getByLabelText('服务名或 traceId'), manualId.toUpperCase());
  expect(screen.queryByLabelText('traceId')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '查询' }));
  expect(query).toHaveBeenLastCalledWith(manualId, undefined);
});

it('keeps the selected source for listed and manually entered trace IDs', async () => {
  const listedId = 'a'.repeat(32);
  const manualId = 'b'.repeat(32);
  const sources = vi.spyOn(TraceLogApi, 'sources').mockResolvedValue({
    jobs: ['solacloud-local', 'wzj-local'],
  });
  const errors = vi.spyOn(TraceLogApi, 'errors').mockResolvedValue({
    list: [
      { traceId: listedId, timestampNs: '1795269821000000000', service: 'wzj-api', kind: 'http' },
    ],
    truncated: false,
  });
  const query = vi.spyOn(TraceLogApi, 'query').mockResolvedValue({
    list: [],
    truncated: false,
    incompleteStructure: false,
  });
  onTestFinished(() => {
    sources.mockRestore();
    errors.mockRestore();
    query.mockRestore();
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogPage />
    </QueryClientProvider>,
  );

  const source = await screen.findByLabelText('日志来源');
  expect(source).toHaveDisplayValue('solacloud-local');
  await user.selectOptions(source, 'wzj-local');
  await user.click(screen.getByRole('button', { name: '查询' }));
  expect(errors).toHaveBeenLastCalledWith(
    { job: 'wzj-local', kind: 'http' },
    expect.any(AbortSignal),
  );
  await user.click(await screen.findByRole('button', { name: `查看链路 ${listedId}` }));
  expect(query).toHaveBeenLastCalledWith(listedId, { job: 'wzj-local' });
  await user.click(screen.getByRole('button', { name: '返回错误链路' }));
  expect(screen.getByLabelText('日志来源')).toHaveValue('wzj-local');
  await user.click(screen.getByLabelText('服务名或 traceId'));
  await user.paste(manualId);
  await user.click(screen.getByRole('button', { name: '查询' }));
  expect(query).toHaveBeenLastCalledWith(manualId, { job: 'wzj-local' });
});

it('opens a slow sample in the waterfall and preserves the expanded ranking on return', async () => {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  const traceId = 'a'.repeat(32);
  const service = 'course-service';
  const row = {
    service,
    route: '/course/detail',
    method: 'GET',
    count: 20,
    slowCount: 12,
    averageMs: 1488,
    p95Ms: 2480,
    maxMs: 2480,
  };
  const timestampNs = '1795269821000000000';
  vi.spyOn(TraceLogApi, 'sources').mockResolvedValue({ jobs: ['sola', 'wzj'] });
  vi.spyOn(TraceLogApi, 'errors').mockResolvedValue({ list: [], truncated: false });
  vi.spyOn(TraceLogApi, 'ranking').mockResolvedValue({ list: [row] });
  vi.spyOn(TraceLogApi, 'slow').mockResolvedValue({
    list: [{ traceId, timestampNs, durationMs: 2480, status: 200 }],
  });
  const entries = [
    {
      kind: 'http',
      method: 'GET',
      name: row.route,
      status: 200,
      spanId: '1'.repeat(16),
      startedAtMs: 1000,
      durationMs: 2480,
    },
    {
      kind: 'method',
      name: 'CourseQuery.listStudents',
      spanId: '2'.repeat(16),
      parentSpanId: '1'.repeat(16),
      startedAtMs: 1460,
      durationMs: 1620,
    },
  ].map((event) => ({
    entryId: event.spanId,
    timestampNs,
    service,
    instance: 'local',
    instanceAddress: null,
    level: 'INFO',
    message: JSON.stringify({ schemaVersion: 1, traceId, ...event }),
  }));
  const query = vi
    .spyOn(TraceLogApi, 'query')
    .mockResolvedValue({ list: entries, truncated: false, incompleteStructure: false });
  vi.spyOn(TraceLogApi, 'detail').mockResolvedValue({
    message: JSON.stringify({
      schemaVersion: 1,
      methodDetails: { input: { state: 'captured', value: { courseId: 21764 } } },
    }),
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogPage />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: '慢接口排行' }));
  await user.selectOptions(await screen.findByLabelText('日志来源'), 'wzj');
  await user.click(screen.getByRole('button', { name: '查询' }));
  await user.click(await screen.findByText('60.0%'));
  await user.click(await screen.findByText(/查看瀑布图/));
  expect(await screen.findByText('65.3%')).toBeVisible();
  expect(query).toHaveBeenCalledWith(traceId, { job: 'wzj' });
  expect(await screen.findByText(/21764/)).toBeVisible();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const minimum = screen.getByRole('spinbutton', { name: /最低耗时/ });
  await user.type(minimum, '1620');
  expect(screen.getByRole('button', { name: 'CourseQuery.listStudents' })).toBeVisible();
  await user.type(minimum, '.1');
  expect(screen.queryByRole('button', { name: 'CourseQuery.listStudents' })).toBeNull();
  expect(screen.getByText('总耗时 2,480 ms')).toBeVisible();
  await user.click(screen.getByText('调用图'));
  const graphMinimum = screen.getByRole('spinbutton', { name: /最低耗时/ });
  expect(graphMinimum).toHaveValue(1620.1);
  await user.clear(graphMinimum);
  await user.type(graphMinimum, '3000');
  expect(screen.getByText('没有符合筛选条件的调用')).toBeVisible();
  await user.click(screen.getByText('瀑布图'));
  expect(screen.getByText('没有符合筛选条件的调用')).toBeVisible();
  await user.click(screen.getByRole('button', { name: '清除耗时筛选' }));
  expect(screen.getByRole('button', { name: 'CourseQuery.listStudents' })).toBeVisible();
  expect(query).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('button', { name: '收起全部' }));
  expect(screen.queryByRole('button', { name: 'CourseQuery.listStudents' })).toBeNull();
  await user.click(screen.getByText('返回慢接口排行'));
  expect(screen.getByText('最近慢请求')).toBeVisible();
  expect(screen.getByLabelText('日志来源')).toHaveValue('wzj');
});

it('uses imported events for ranking, waterfall and detail without sending records to the gateway', async () => {
  onTestFinished(() => {
    vi.restoreAllMocks();
  });
  vi.spyOn(TraceLogApi, 'sources').mockResolvedValue({ jobs: ['online'] });
  vi.spyOn(TraceLogApi, 'errors').mockResolvedValue({ list: [], truncated: false });
  const online = vi.spyOn(TraceLogApi, 'detail');
  const query = vi.spyOn(TraceLogApi, 'query');
  const rank = vi.spyOn(TraceLogApi, 'ranking');
  const traceId = 'c'.repeat(32);
  const http = {
    schemaVersion: 1,
    traceId,
    spanId: '1'.repeat(16),
    kind: 'http',
    method: 'GET',
    name: '/local',
    service: 'local',
    instance: '1',
    startedAtMs: 1700000000000,
    durationMs: 1300,
    outcome: 'failed',
    status: 503,
  };
  const method = {
    ...http,
    spanId: '2'.repeat(16),
    parentSpanId: http.spanId,
    kind: 'method',
    name: 'Course.load',
    durationMs: 1200,
    methodDetails: { input: { state: 'captured', value: [21764] } },
  };
  const standalone = { ...method, traceId: 'd'.repeat(32) };
  const content = [
    JSON.stringify(method),
    'broken',
    JSON.stringify(http),
    JSON.stringify(standalone),
  ].join('\r\n');
  const file = new File([content], 'events.jsonl');
  // jsdom 的 Blob 缺少 arrayBuffer 和 text，用 Node Blob 提供分片读取。
  const blob = new NodeBlob([content]);
  Object.defineProperty(file, 'slice', { value: blob.slice.bind(blob) });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogPage />
    </QueryClientProvider>,
  );
  await user.upload(screen.getByLabelText('选择日志文件'), file);
  expect(await screen.findByText(/已跳过 1 条/)).toBeVisible();
  expect(screen.getByText(traceId)).toBeVisible();
  expect(screen.getByText(standalone.traceId)).toBeVisible();
  await user.click(screen.getByText('错误链路'));
  expect(await screen.findByText('GET /local')).toBeVisible();
  expect(screen.queryByText(standalone.traceId)).not.toBeInTheDocument();
  await user.click(screen.getByText('慢接口排行'));
  await user.click(await screen.findByText('100.0%'));
  await user.click(await screen.findByText(/查看瀑布图/));
  expect(await screen.findByText(/21764/)).toBeVisible();
  expect(online).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
  expect(rank).not.toHaveBeenCalled();
  await user.click(screen.getByText('返回慢接口排行'));
  await user.click(screen.getByText('返回在线日志'));
  expect(screen.queryByText('文件链路')).toBeNull();
});
