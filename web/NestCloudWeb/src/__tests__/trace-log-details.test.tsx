import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, onTestFinished, vi } from 'vitest';
import { TraceLogApi } from '../modules/system/api/traceLogApi';
import { TraceLogDetails } from '../modules/system/components/TraceLogDetails';
import { TraceLogResults } from '../modules/system/components/TraceLogResults';

it('loads one authorized detail on demand and formats the complete log next to its HTTP sections', async () => {
  const prefix = '[2026-12-03 11:44:00] INFO [ServiceRequestLog] ';
  const payload = {
    upstreamAddress: '127.0.0.1:3201',
    error: 'client_disconnected',
    httpDetails: {
      requestHeaders: { state: 'captured', value: { cookie: '[REDACTED]' } },
      params: { state: 'captured', value: {} },
      query: { state: 'captured', value: { page: 0, active: false } },
      requestBody: { state: 'empty' },
      responseBody: { state: 'empty' },
    },
  };
  const message = prefix + JSON.stringify(payload);
  const fetchDetail = vi.spyOn(TraceLogApi, 'detail').mockResolvedValue({ message });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogDetails traceId="trace" entryId="entry" />
    </QueryClientProvider>,
  );
  expect(fetchDetail).not.toHaveBeenCalled();
  await user.click(screen.getByText('查看详情'));
  const requestHeaders = await screen.findByText('请求头', { exact: true });
  expect(screen.queryByRole('heading', { name: '路径参数' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: '请求正文' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '查询参数' })).toBeVisible();
  expect(screen.getByText(/"active": false/)).toBeVisible();
  expect(within(screen.getByRole('region', { name: '响应' })).getByText('无正文')).toBeVisible();
  expect(requestHeaders.closest('details')).not.toHaveAttribute('open');
  await user.click(requestHeaders);
  expect(screen.getByText(/"cookie": "\[REDACTED\]"/)).toBeVisible();
  expect(screen.queryByText(message)).not.toBeInTheDocument();
  const raw = screen.getByText('日志原文');
  await user.click(raw);
  expect(raw.closest('details')?.querySelector('code')?.textContent).toBe(
    `${prefix}\n${JSON.stringify(payload, null, 2)}`,
  );
  expect(fetchDetail).toHaveBeenCalledTimes(1);
});

function mockTraceDiagramBrowserAPIs() {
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
  const dialog = HTMLDialogElement.prototype;
  if (!dialog.showModal) {
    dialog.showModal = function () {
      this.open = true;
    };
    dialog.close = function () {
      this.open = false;
    };
    onTestFinished(() => {
      Reflect.deleteProperty(dialog, 'showModal');
      Reflect.deleteProperty(dialog, 'close');
    });
  }
}

it('shows distinct enqueue and Worker nodes and retains individual retry details during playback', async () => {
  mockTraceDiagramBrowserAPIs();
  const span = (index: number) => index.toString(16).padStart(16, '0');
  const job = { kind: 'queue', queue: 'attachments', name: 'indexAttachment', jobId: 'job-7' };
  const entries = [
    { ...job, phase: 'enqueue', outcome: 'succeeded' },
    { ...job, phase: 'process', attempt: 1, parentSpanId: span(1), outcome: 'failed' },
    { ...job, phase: 'process', attempt: 2, parentSpanId: span(1), outcome: 'succeeded' },
  ].map((event, index) => ({
    entryId: `job-entry-${index + 1}`,
    service: index ? 'file-worker' : 'file-service',
    instance: index ? 'file-worker-instance' : 'file-service-instance',
    instanceAddress: null,
    timestampNs: `${1795269822000 + index * 50}000000`,
    level: 'INFO',
    message: `[time] INFO [traceId=${'a'.repeat(32)} spanId=${span(index + 1)}] [BullMQTrace] ${JSON.stringify({ ...event, startedAtMs: 1795269822000 + index * 50, durationMs: 8 })}`,
  }));
  const fetchDetail = vi.spyOn(TraceLogApi, 'detail').mockImplementation(async (_trace, id) => ({
    message: entries.find(({ entryId }) => entryId === id)!.message,
  }));
  onTestFinished(() => {
    fetchDetail.mockRestore();
  });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogResults traceId="trace" entries={entries} truncated={false} />
    </QueryClientProvider>,
  );
  const enqueue = screen.getByRole('button', {
    name: /入队 indexAttachment.*队列 attachments.*任务 job-7/,
  });
  const worker = screen.getByRole('button', {
    name: /Worker · indexAttachment · attachments · ID job-7.*2 次执行.*1 次失败/,
  });
  expect(enqueue).toHaveAttribute('data-node-kind', 'enqueue');
  expect(worker).toHaveAttribute('data-node-kind', 'worker');
  await user.click(enqueue);
  const enqueueDialog = screen.getByRole('dialog', { name: '入队详情 indexAttachment' });
  expect(within(enqueueDialog).getByText('job-7')).toBeVisible();
  expect(within(enqueueDialog).getByText('8 ms')).toBeVisible();
  await user.click(within(enqueueDialog).getByRole('button', { name: '关闭' }));
  const next = within(screen.getByRole('group', { name: '步骤播放' })).getByRole('button', {
    name: '下一步',
  });
  await user.click(next);
  await user.click(next);
  await user.click(next);
  expect(screen.getByText('#3 Worker indexAttachment · 第 2 次')).toBeVisible();
  await user.click(worker);
  const workerDialog = screen.getByRole('dialog', { name: /按次调用详情 Worker/ });
  expect(
    within(workerDialog).getByRole('heading', { name: '执行 #3 · 第 2 次尝试' }),
  ).toBeVisible();
  expect(within(workerDialog).getByRole('button', { name: '查看 #2 · 失败' })).toBeVisible();
  expect(fetchDetail).toHaveBeenLastCalledWith(
    'trace',
    'job-entry-3',
    { signal: expect.any(AbortSignal), range: undefined },
  );
});

it('shows a method node from its summary and loads its input and output when selected', async () => {
  mockTraceDiagramBrowserAPIs();
  const prefix =
    '[2026-12-03 11:44:00] INFO  [traceId=' +
    'a'.repeat(32) +
    ' spanId=' +
    'b'.repeat(16) +
    '] [TraceMethod] ';
  const summary = {
    kind: 'method',
    name: 'FileService.load',
    outcome: 'succeeded',
    durationMs: 2,
  };
  const payload = {
    ...summary,
    methodDetails: {
      input: { state: 'captured', value: { fileId: 42 } },
      output: { state: 'truncated', value: { found: true } },
    },
  };
  const suffix = '\n额外日志文本';
  const message = prefix + JSON.stringify(payload) + suffix;
  const fetchDetail = vi.spyOn(TraceLogApi, 'detail').mockResolvedValue({ message });
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogResults
        traceId="trace"
        truncated={false}
        entries={[
          {
            entryId: 'method-entry',
            service: 'system-service',
            instance: 'system-service',
            instanceAddress: null,
            timestampNs: '1795269821000000000',
            level: 'INFO',
            message: prefix + JSON.stringify(summary),
          },
        ]}
      />
    </QueryClientProvider>,
  );
  expect(fetchDetail).not.toHaveBeenCalled();
  const node = screen.getByRole('button', { name: /FileService\.load · 成功 · 2 ms/u });
  expect(node).toHaveAttribute('data-status', 'succeeded');
  await user.click(node);
  const dialogView = within(screen.getByRole('dialog', { name: '方法详情 FileService.load' }));
  expect(dialogView.getByRole('heading', { name: 'FileService.load' })).toBeVisible();
  expect(dialogView.getByText('#1', { exact: true })).toBeVisible();
  expect(dialogView.getByText('2 ms', { exact: true })).toBeVisible();
  expect(dialogView.getByText('成功', { exact: true })).toBeVisible();
  expect(await screen.findByRole('heading', { name: '入参' })).toBeVisible();
  expect(screen.getByRole('heading', { name: '出参' })).toBeVisible();
  expect(screen.getByText(/"fileId": 42/u)).toBeVisible();
  expect(screen.getByText(/"found": true/u)).toBeVisible();
  expect(screen.getByText('已截断')).toBeVisible();
  expect(screen.queryByText(message)).not.toBeInTheDocument();
  const raw = dialogView.getByText('日志原文');
  await user.click(raw);
  expect(raw.closest('details')?.querySelector('code')?.textContent).toBe(
    `${prefix}\n${JSON.stringify(payload, null, 2)}${suffix}`,
  );
  expect(fetchDetail).toHaveBeenCalledExactlyOnceWith('trace', 'method-entry', {
    signal: expect.any(AbortSignal),
    range: undefined,
  });
});

it('opens the first method invocation outside its playback step and the matching invocation at its step', async () => {
  mockTraceDiagramBrowserAPIs();
  const entries = [3, 2, 1].map((number) => ({
    entryId: `method-${number}`,
    service: 'system-service',
    instance: 'system-service-local',
    instanceAddress: null,
    timestampNs: String(1795269821000000000n + BigInt(number) * 1000000n),
    level: 'INFO',
    message:
      `[2026-12-03 11:44:00] INFO [traceId=${'a'.repeat(32)} spanId=${String(number).padStart(16, '0')}] [TraceMethod] ` +
      JSON.stringify({
        kind: 'method',
        name: number === 3 ? 'FileService.save' : 'FileService.load',
        outcome: 'succeeded',
      }),
  }));
  const fetchDetail = vi.spyOn(TraceLogApi, 'detail').mockResolvedValue({ message: '' });
  onTestFinished(() => fetchDetail.mockRestore());
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TraceLogResults traceId="trace" truncated={false} entries={entries} />
    </QueryClientProvider>,
  );

  const method = screen.getByRole('button', { name: 'FileService.load · 2 次调用' });
  await user.click(method);
  const calls = () => within(screen.getByRole('dialog', { name: '按次调用详情 FileService.load' }));
  expect(calls().getByRole('heading', { name: '调用 #1' })).toBeVisible();
  expect(calls().getByRole('button', { name: /查看 #1/, pressed: true })).toBeVisible();
  expect(fetchDetail).toHaveBeenLastCalledWith('trace', 'method-1', {
    signal: expect.any(AbortSignal),
    range: undefined,
  });
  await user.click(calls().getByRole('button', { name: /查看 #2/ }));
  expect(calls().getByRole('heading', { name: '调用 #2' })).toBeVisible();
  await user.click(calls().getByRole('button', { name: '关闭' }));

  const next = screen.getByRole('button', { name: '下一步' });
  await user.click(next);
  await user.click(next);
  await user.click(method);
  expect(calls().getByRole('heading', { name: '调用 #2' })).toBeVisible();
  await user.click(calls().getByRole('button', { name: '关闭' }));
  await user.click(next);
  await user.click(method);
  expect(calls().getByRole('heading', { name: '调用 #1' })).toBeVisible();
});

it('emphasizes only the directly connected nodes when selecting a method link', async () => {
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
  const span = (number: number) => number.toString(16).padStart(16, '0');
  const entries = [1, 2, 3].map((number) => ({
    timestampNs: String(1795269821000000000n + BigInt(number)),
    entryId: String(number),
    service: 'middleware-service',
    instance: 'middleware-service-local',
    instanceAddress: null,
    level: 'INFO',
    message:
      `[2026-12-03 11:44:00] INFO [traceId=${'a'.repeat(32)} spanId=${span(number)}] [${number === 1 ? 'ServiceRequestLog' : 'TraceMethod'}] ` +
      JSON.stringify(
        number === 1
          ? { status: 200 }
          : { kind: 'method', name: `FileService.step${number}`, parentSpanId: span(1) },
      ),
  }));
  const user = userEvent.setup();
  const { container } = render(
    <TraceLogResults traceId="trace" entries={entries} truncated={false} />,
  );
  const edge = screen.getByRole('button', { name: '方法连线 #1 → #2' });
  await user.click(edge);
  expect(edge).toHaveAttribute('aria-pressed', 'true');
  expect(
    Array.from(container.querySelectorAll('[data-edge-linked="true"]'), (node) =>
      node.getAttribute('data-call-number'),
    ),
  ).toEqual(['1', '2']);
  edge.focus();
  await user.keyboard('{Enter}');
  expect(edge).toHaveAttribute('aria-pressed', 'false');
});
