import { EventEmitter } from 'node:events';
import { HttpTraceLog } from '@solacloud/http-trace-log';
import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

describe('Creation HTTP log', () => {
  it.each([
    '/api/creation/draft',
    '/api/creation/public/feed',
    '/api/system/creation/draft',
    '/api/system/creation/list',
    '/api/file/creation/preview',
  ])('omits private content and identifiers for %s', (path) => {
    const log = vi.fn();
    const request = {
      method: 'POST',
      originalUrl: path,
      route: { path },
      headers: { 'content-type': 'application/json' },
      query: { keyword: 'private-search' },
      body: { document: { title: 'private-title' } },
    } as unknown as Request;
    const response = Object.assign(new EventEmitter(), {
      statusCode: 200,
      json: vi.fn(),
      getHeaders: () => ({}),
    });
    HttpTraceLog.observe({ log })(request, response as unknown as Response, vi.fn());
    response.json({ blocks: [{ text: 'private-text' }] });
    response.emit('finish');
    const details = log.mock.calls[0][0].httpDetails;
    for (const field of ['query', 'requestBody', 'responseBody']) {
      expect(details[field]).toEqual({ state: 'skipped' });
    }
    expect(JSON.stringify(details)).not.toContain('private-');
  });
});
