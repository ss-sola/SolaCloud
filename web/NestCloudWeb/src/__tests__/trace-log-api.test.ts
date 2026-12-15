import { describe, expect, it, vi } from 'vitest';
import { TraceLogApi, type TraceLogEntry } from '../modules/system/api/traceLogApi';
import { ApiClient } from '../shared/api/apiClient';

const traceId = 'a'.repeat(32);

function row(entryId: string, timestampNs: string): TraceLogEntry {
  return {
    entryId,
    timestampNs,
    service: 'system-service',
    instance: 'system-service-3200',
    instanceAddress: null,
    level: 'INFO',
    message: '',
  };
}

describe('trace log structure pagination', () => {
  it('applies the same source and inclusive date range to errors, every page, and details', async () => {
    const range = { startDate: '2026-11-20', endDate: '2026-11-21', job: 'wzj-local' };
    const window = {
      job: range.job,
      startAtMs: new Date(2026, 10, 20).getTime(),
      endAtMs: new Date(2026, 10, 22).getTime(),
    };
    const entry = row('entry', '1795269821007000000');
    const signal = new AbortController().signal;
    const request = vi.spyOn(ApiClient, 'request').mockResolvedValue({ list: [], message: '' });
    const get = vi
      .spyOn(ApiClient, 'get')
      .mockResolvedValueOnce({
        list: [entry],
        truncated: true,
        nextStructureBeforeNs: entry.timestampNs,
      })
      .mockResolvedValueOnce({ list: [] });

    await TraceLogApi.errors({ service: 'system-service', ...range }, signal);
    await TraceLogApi.query(traceId, range);
    await TraceLogApi.detail(traceId, entry.entryId, { signal, range });
    expect(request).toHaveBeenNthCalledWith(1, '/api/system/trace-logs/errors', {
      query: { service: 'system-service', ...window },
      signal,
    });
    expect(get.mock.calls.map(([, query]) => query)).toEqual([
      { traceId, structureBeforeNs: undefined, ...window },
      { traceId, structureBeforeNs: entry.timestampNs, ...window },
    ]);
    expect(request).toHaveBeenNthCalledWith(2, '/api/system/trace-logs/detail', {
      query: { traceId, entryId: entry.entryId, ...window },
      signal,
    });
  });

  it('merges all structural pages with the ordinary entries, removing duplicates', async () => {
    const latest = row('latest', '1795269821009000000');
    const middle = row('middle', '1795269821008000000');
    const first = row('first', '1795269821007000000');
    const get = vi
      .spyOn(ApiClient, 'get')
      .mockResolvedValueOnce({
        list: [latest, first],
        truncated: true,
        nextStructureBeforeNs: latest.timestampNs,
      })
      .mockResolvedValueOnce({
        list: [middle],
        truncated: false,
        nextStructureBeforeNs: middle.timestampNs,
      })
      .mockResolvedValueOnce({ list: [first], truncated: false });

    await expect(TraceLogApi.query(traceId)).resolves.toEqual({
      list: [first, middle, latest],
      truncated: true,
      incompleteStructure: false,
    });
    expect(get.mock.calls.map(([, query]) => query?.structureBeforeNs)).toEqual([
      undefined,
      latest.timestampNs,
      middle.timestampNs,
    ]);
  });

  it.each(['request failed', 'cursor repeated', 'invalid cursor'])(
    'preserves results when %s',
    async (failure) => {
      const first = row('first', '1795269821008000000');
      const get = vi.spyOn(ApiClient, 'get').mockResolvedValueOnce({
        list: [first],
        truncated: false,
        nextStructureBeforeNs: failure === 'invalid cursor' ? 'bad' : first.timestampNs,
      });
      if (failure === 'cursor repeated') {
        get.mockResolvedValueOnce({ list: [first], nextStructureBeforeNs: first.timestampNs });
      } else {
        get.mockRejectedValueOnce(new Error('failed'));
      }

      await expect(TraceLogApi.query(traceId)).resolves.toEqual({
        list: [first],
        truncated: false,
        incompleteStructure: true,
      });
      expect(get).toHaveBeenCalledTimes(failure === 'invalid cursor' ? 1 : 2);
    },
  );
});
