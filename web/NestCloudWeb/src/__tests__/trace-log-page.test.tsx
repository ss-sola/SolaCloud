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
  expect(query).not.toHaveBeenCalled();
  expect(errors).toHaveBeenCalledWith({}, expect.any(AbortSignal));
  await user.type(screen.getByLabelText('服务名或 traceId'), 'rag-service');
  await user.selectOptions(screen.getByLabelText('错误类型'), 'http');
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
  expect(errors).toHaveBeenLastCalledWith({}, expect.any(AbortSignal));
  await user.type(screen.getByLabelText('服务名或 traceId'), manualId.toUpperCase());
  expect(screen.queryByLabelText('traceId')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: '查询' }));
  expect(query).toHaveBeenLastCalledWith(manualId, undefined);
});
