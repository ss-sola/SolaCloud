import { describe, it, expect, vi, beforeEach } from 'vitest';
const { MockQueue, queueInstances, redisQuit, MockRedis } = vi.hoisted(() => {
  const queueInstances: any[] = [];
  const redisQuit = vi.fn();

  class MockQueue {
    name: string;
    nextMetadata?: string;
    add = vi.fn((name: string, data: unknown, options?: object) =>
      this.addJob(
        name,
        data,
        this.nextMetadata ? { ...options, telemetry: { metadata: this.nextMetadata } } : options,
      ),
    );
    enqueue = vi.fn();
    getJobSchedulers = vi.fn();
    upsertJobScheduler = vi.fn();
    getJob = vi.fn();
    close = vi.fn();

    constructor(
      name: string,
      readonly options: unknown,
    ) {
      this.name = name;
      queueInstances.push(this);
    }

    protected addJob(name: string, data: unknown, options?: object) {
      return this.enqueue(name, data, options);
    }
  }

  class MockRedis {
    quit = redisQuit;
  }

  return { MockQueue, queueInstances, redisQuit, MockRedis };
});

vi.mock('bullmq', () => ({
  Queue: MockQueue,
}));

vi.mock('ioredis', () => ({
  default: MockRedis,
}));

import { ContextService, ProjectException } from '@nest-cloud/sdk';
import { TaskQueueService } from '../modules/task/service/task-queue.service';
import {
  TASK_UPLOAD_CLEANUP_JOB_NAME,
  TASK_UPLOAD_CLEANUP_QUEUE_NAME,
  ATTACHMENT_VECTORIZE_JOB_NAME,
  ATTACHMENT_VECTORIZE_QUEUE_NAME,
  ATTACHMENT_VECTORIZE_COMPLETE_JOB_NAME,
  ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME,
} from '../modules/task/task.constants';

const createJob = (id: string) => ({
  id,
  name: TASK_UPLOAD_CLEANUP_JOB_NAME,
  data: { ok: true },
  attemptsMade: 0,
  timestamp: 1,
  delay: 0,
  getState: vi.fn().mockResolvedValue('waiting'),
  remove: vi.fn(),
});

describe('TaskQueueService', () => {
  beforeEach(() => {
    queueInstances.length = 0;
    redisQuit.mockClear();
  });

  it('creates one queue for each task type', () => {
    const service = new TaskQueueService();

    expect(service.getQueues()).toHaveLength(3);
    const queueNames = service.getQueues().map((q) => q.name);
    expect(queueNames).toContain(TASK_UPLOAD_CLEANUP_QUEUE_NAME);
    expect(queueNames).toContain(ATTACHMENT_VECTORIZE_QUEUE_NAME);
    expect(queueNames).toContain(ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME);
    expect(
      queueInstances.every((queue) => queue.options.telemetry === service.getTelemetry()),
    ).toBe(true);
  });

  it('routes jobs to task specific queue', async () => {
    const service = new TaskQueueService();
    const job = createJob('1');
    queueInstances[0].enqueue.mockResolvedValue(job);

    const record = await service.addJob(TASK_UPLOAD_CLEANUP_JOB_NAME, {
      ok: true,
    });

    expect(queueInstances[0].enqueue).toHaveBeenCalledWith(
      TASK_UPLOAD_CLEANUP_JOB_NAME,
      { ok: true },
      expect.objectContaining({ removeOnComplete: true }),
    );
    expect(record.queueName).toBe(TASK_UPLOAD_CLEANUP_QUEUE_NAME);
  });

  it('keeps native job telemetry, retry defaults, and business headers when calling Queue.add directly', async () => {
    const service = new TaskQueueService();
    const queue = queueInstances[1];
    queue.nextMetadata = 'native carrier';
    queue.enqueue.mockResolvedValue(createJob('1'));
    const request = vi.spyOn(ContextService, 'getOptionalReq').mockReturnValue({
      headers: {
        authorization: 'test-authorization',
        cookie: 'test-session',
        traceparent: 'previous trace',
        'X-Nest-Live-Context': 'temporary watch data',
        'idempotency-key': 'previous operation',
      },
    } as unknown as ReturnType<typeof ContextService.getOptionalReq>);
    try {
      await service
        .getQueue(ATTACHMENT_VECTORIZE_JOB_NAME)
        .add(ATTACHMENT_VECTORIZE_JOB_NAME, { fileId: 10 });
      expect(queue.enqueue).toHaveBeenCalledWith(
        ATTACHMENT_VECTORIZE_JOB_NAME,
        { fileId: 10, _headers: { authorization: 'test-authorization', cookie: 'test-session' } },
        {
          attempts: expect.any(Number),
          backoff: { type: 'exponential', delay: expect.any(Number) },
          delay: 0,
          removeOnComplete: true,
          removeOnFail: false,
          telemetry: { metadata: 'native carrier' },
        },
      );
    } finally {
      request.mockRestore();
    }
  });

  it('rejects unsupported task types', async () => {
    const service = new TaskQueueService();

    await expect(service.addJob('unknown-task', {})).rejects.toBeInstanceOf(ProjectException);
  });

  it('upgrades an existing repeatable job without creating a second scheduler', async () => {
    const service = new TaskQueueService();
    const queue = queueInstances[0];
    const pattern = '0 0 * * *';
    queue.getJobSchedulers.mockResolvedValue([
      { name: TASK_UPLOAD_CLEANUP_JOB_NAME, key: 'previous-key' },
    ]);
    queue.upsertJobScheduler.mockResolvedValue(createJob('repeat:previous-key:1'));

    const record = await service.addRepeatableJob(
      TASK_UPLOAD_CLEANUP_JOB_NAME,
      { ok: true },
      pattern,
    );
    expect(record.id).toBe('repeat:previous-key:1');
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'previous-key',
      { pattern },
      {
        name: TASK_UPLOAD_CLEANUP_JOB_NAME,
        data: { ok: true },
        opts: { removeOnComplete: true, removeOnFail: false, telemetry: { omitContext: true } },
      },
    );
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('gets and removes jobs from task specific queue', async () => {
    const service = new TaskQueueService();
    const job = createJob('1');
    queueInstances[0].getJob.mockResolvedValue(job);

    const record = await service.getJob('1', TASK_UPLOAD_CLEANUP_JOB_NAME);
    const removeResult = await service.removeJob('1', TASK_UPLOAD_CLEANUP_JOB_NAME);

    expect(record?.queueName).toBe(TASK_UPLOAD_CLEANUP_QUEUE_NAME);
    expect(job.remove).toHaveBeenCalledTimes(1);
    expect(removeResult).toEqual({
      id: '1',
      removed: true,
      queueName: TASK_UPLOAD_CLEANUP_QUEUE_NAME,
    });
  });

  it('closes all queues and redis connection', async () => {
    const service = new TaskQueueService();

    await service.close();

    expect(queueInstances[0].close).toHaveBeenCalledTimes(1);
    expect(redisQuit).toHaveBeenCalledTimes(1);
  });
});
