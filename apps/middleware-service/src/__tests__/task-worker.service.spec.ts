import { describe, it, expect, vi, beforeEach } from 'vitest';
const { MockWorker, mockWorkerInstances } = vi.hoisted(() => {
  const instances: any[] = [];

  class MockWorker {
    name: string;
    processor: () => Promise<unknown> | unknown;
    options: unknown;
    on = vi.fn();
    close = vi.fn();

    constructor(name: string, processor: () => Promise<unknown> | unknown, options: unknown) {
      this.name = name;
      this.processor = processor;
      this.options = options;
      instances.push(this);
    }
  }

  return { MockWorker, mockWorkerInstances: instances };
});

vi.mock('bullmq', async (importOriginal) => ({
  ...(await importOriginal<typeof import('bullmq')>()),
  Worker: MockWorker,
}));

import { ContextService, createBullMQTelemetry } from '@nest-cloud/sdk';
import { SpanKind } from 'bullmq';
import { TaskWorkerService } from '../modules/task/service/task-worker.service';
import {
  TASK_UPLOAD_CLEANUP_JOB_NAME,
  TASK_UPLOAD_CLEANUP_QUEUE_NAME,
  ATTACHMENT_VECTORIZE_JOB_NAME,
  ATTACHMENT_VECTORIZE_QUEUE_NAME,
  ATTACHMENT_VECTORIZE_COMPLETE_JOB_NAME,
  ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME,
} from '../modules/task/task.constants';

describe('TaskWorkerService', () => {
  beforeEach(() => {
    mockWorkerInstances.length = 0;
  });

  it('creates upload cleanup worker and schedules repeatable job', async () => {
    const telemetry = createBullMQTelemetry();
    const queueService = {
      getConnection: vi.fn().mockReturnValue({}),
      getPrefix: vi.fn().mockReturnValue('middleware'),
      getTelemetry: () => telemetry,
      addRepeatableJob: vi.fn().mockResolvedValue({}),
      close: vi.fn(),
    };
    const fileService = {
      cleanupExpiredTemporaryFiles: vi.fn().mockResolvedValue({ removed: 1 }),
    };
    const fileUploadSessionService = {
      cleanupExpiredUploadSessions: vi.fn().mockResolvedValue({ removed: 2 }),
    };
    const ragServiceClient = {
      describeAttachment: vi.fn().mockResolvedValue({ data: true }),
      deleteByFile: vi.fn().mockResolvedValue({ data: true }),
    };
    const service = new TaskWorkerService(
      queueService as any,
      fileService as any,
      fileUploadSessionService as any,
      ragServiceClient as any,
    );

    await service.afterApplicationBootstrap();

    expect(mockWorkerInstances).toHaveLength(3);
    expect(mockWorkerInstances[0].name).toBe(TASK_UPLOAD_CLEANUP_QUEUE_NAME);
    expect(mockWorkerInstances[1].name).toBe(ATTACHMENT_VECTORIZE_QUEUE_NAME);
    expect(mockWorkerInstances[2].name).toBe(ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME);
    expect(mockWorkerInstances.every((worker) => worker.options.telemetry === telemetry)).toBe(
      true,
    );

    expect(queueService.addRepeatableJob).toHaveBeenCalledWith(
      TASK_UPLOAD_CLEANUP_JOB_NAME,
      expect.objectContaining({ ttlMs: expect.any(Number) }),
      expect.any(String),
    );
  });

  it('closes workers before queue service', async () => {
    const queueService = {
      getConnection: vi.fn().mockReturnValue({}),
      getPrefix: vi.fn().mockReturnValue('middleware'),
      getTelemetry: createBullMQTelemetry,
      addRepeatableJob: vi.fn().mockResolvedValue({}),
      close: vi.fn(),
    };
    const fileService = {
      cleanupExpiredTemporaryFiles: vi.fn(),
    };
    const fileUploadSessionService = {
      cleanupExpiredUploadSessions: vi.fn(),
    };
    const ragServiceClient = {
      describeAttachment: vi.fn().mockResolvedValue({ data: true }),
      deleteByFile: vi.fn().mockResolvedValue({ data: true }),
    };
    const service = new TaskWorkerService(
      queueService as any,
      fileService as any,
      fileUploadSessionService as any,
      ragServiceClient as any,
    );

    await service.afterApplicationBootstrap();
    await service.onModuleDestroy();

    expect(mockWorkerInstances[0].close).toHaveBeenCalledTimes(1);
    expect(mockWorkerInstances[1].close).toHaveBeenCalledTimes(1);
    expect(mockWorkerInstances[2].close).toHaveBeenCalledTimes(1);
    expect(queueService.close).toHaveBeenCalledTimes(1);
  });

  it('uses the native consumer context for the attachment RPC and preserves the operation key on retry', async () => {
    const telemetry = createBullMQTelemetry();
    const add = vi.fn().mockResolvedValue({ id: 'complete' });
    const queueService = {
      getConnection: vi.fn().mockReturnValue({}),
      getPrefix: vi.fn().mockReturnValue('middleware'),
      getTelemetry: () => telemetry,
      getQueue: vi.fn().mockReturnValue({ add }),
      addRepeatableJob: vi.fn().mockResolvedValue({}),
    };
    const remoteContexts: {
      trace: ReturnType<typeof ContextService.getTrace>;
      auth?: string;
      operationKey?: string;
    }[] = [];
    const describeAttachment = vi.fn(async () => {
      remoteContexts.push({
        trace: ContextService.getTrace(),
        auth: ContextService.getOptionalReq()?.headers.authorization,
        operationKey: ContextService.takeOperationKey(),
      });
      if (remoteContexts.length === 1) throw new Error('retryable RAG failure');
      return { data: 'result' };
    });
    const vectorize = vi.fn().mockResolvedValue({ data: true });
    const service = new TaskWorkerService(
      queueService as any,
      {} as any,
      {} as any,
      {
        describeAttachment,
        autoVectorize: vectorize,
      } as any,
    );
    await service.afterApplicationBootstrap();

    const traceId = 'a'.repeat(32);
    const metadata = JSON.stringify({ traceparent: `00-${traceId}-${'b'.repeat(16)}-01` });
    const attachment = {
      fileId: 42,
      fileUrl: '/sample',
      mimeType: 'image/png',
      fileName: 'sample.png',
    };
    const job = {
      data: { ...attachment, _headers: { authorization: 'test-authorization' } },
      opts: { telemetry: { metadata } },
      queueQualifiedName: `test:${ATTACHMENT_VECTORIZE_QUEUE_NAME}`,
      name: ATTACHMENT_VECTORIZE_JOB_NAME,
      id: 'description',
      timestamp: 1,
    };
    const worker = mockWorkerInstances[1];
    async function runAttempt(processor: (job: unknown) => Promise<unknown>, task: unknown) {
      const parent = telemetry.contextManager.fromMetadata(
        telemetry.contextManager.active(),
        metadata,
      );
      const span = telemetry.tracer.startSpan('process', { kind: SpanKind.CONSUMER }, parent);
      try {
        return await telemetry.contextManager.with(span.setSpanOnContext(parent), () =>
          processor(task),
        );
      } finally {
        span.end();
      }
    }
    await expect(runAttempt(worker.processor, job)).rejects.toThrow('retryable RAG failure');
    expect(add).not.toHaveBeenCalled();
    await runAttempt(worker.processor, job);

    expect(describeAttachment).toHaveBeenCalledWith(attachment);
    expect(remoteContexts).toHaveLength(2);
    expect(remoteContexts[0]).toMatchObject({
      trace: { traceId },
      auth: 'test-authorization',
      operationKey: expect.any(String),
    });
    expect(remoteContexts[1]).toMatchObject({
      trace: { traceId },
      auth: 'test-authorization',
      operationKey: remoteContexts[0].operationKey,
    });
    expect(remoteContexts[0].trace?.spanId).not.toBe(remoteContexts[1].trace?.spanId);
    expect(add).toHaveBeenCalledWith(ATTACHMENT_VECTORIZE_COMPLETE_JOB_NAME, {
      ...attachment,
      description: 'result',
    });

    await runAttempt(mockWorkerInstances[2].processor, { ...job, data: add.mock.calls[0][1] });
    expect(vectorize).toHaveBeenCalledExactlyOnceWith({ ...attachment, description: 'result' });
  });
});
