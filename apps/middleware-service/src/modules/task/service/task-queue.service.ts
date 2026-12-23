import { ContextService, createBullMQTelemetry, ProjectException } from '@nest-cloud/sdk';
import { Injectable } from '@nestjs/common';
import { Job, JobsOptions, Queue, QueueOptions } from 'bullmq';
import Redis from 'ioredis';
import { MiddlewareConfigKeys } from '../../../config-keys';
import { MiddlewareConfigUtil } from '../../../utils/middleware-config.util';
import {
  DEFAULT_QUEUE_DEFAULT_ATTEMPTS,
  DEFAULT_QUEUE_DEFAULT_BACKOFF_MS,
  DEFAULT_QUEUE_PREFIX,
  TASK_QUEUE_DEFINITIONS,
} from '../task.constants';
import { TaskQueueDefinition, TaskRecord, TaskRemoveResult } from '../task.types';

/** 不需要透传到远程服务的 header */
const STRIP_HEADERS = new Set([
  'host',
  'content-length',
  'traceparent',
  'tracestate',
  'x-nest-live-context',
  'x-operation-id',
  'idempotency-key',
]);

/** 保留业务 RPC 所需请求头。链路上下文由 BullMQ 的 telemetry 独立保存。 */
function withRequestHeaders(data: unknown) {
  const request = ContextService.getOptionalReq();
  if (!request?.headers) return data;
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (STRIP_HEADERS.has(name.toLowerCase())) continue;
    const header = Array.isArray(value) ? value[0] : value;
    if (header) headers[name] = header;
  }
  return Object.keys(headers).length ? { ...(data as object), _headers: headers } : data;
}

class TaskQueue extends Queue {
  /** BullMQ 的 Queue.add 在写入 telemetry 元数据后调用此钩子。 */
  protected override addJob(name: string, data: unknown, options?: JobsOptions): Promise<Job> {
    return super.addJob(name, withRequestHeaders(data), {
      attempts: MiddlewareConfigUtil.getNumber(
        MiddlewareConfigKeys.QueueDefaultAttempts,
        DEFAULT_QUEUE_DEFAULT_ATTEMPTS,
      ),
      backoff: {
        type: 'exponential',
        delay: MiddlewareConfigUtil.getNumber(
          MiddlewareConfigKeys.QueueDefaultBackoffMs,
          DEFAULT_QUEUE_DEFAULT_BACKOFF_MS,
        ),
      },
      delay: 0,
      removeOnComplete: true,
      removeOnFail: false,
      ...options,
    });
  }
}

@Injectable()
export class TaskQueueService {
  private readonly redis: Redis;
  private readonly queues = new Map<string, Queue>();
  private readonly telemetry = createBullMQTelemetry();

  constructor() {
    const prefix = this.getPrefix();
    this.redis = this.createRedisConnection();
    const options: QueueOptions = {
      connection: this.redis,
      prefix,
      telemetry: this.telemetry,
    };
    for (const definition of TASK_QUEUE_DEFINITIONS) {
      this.queues.set(definition.taskName, new TaskQueue(definition.queueName, options));
    }
  }

  getQueue(taskName: string) {
    return this.getRequiredQueue(taskName);
  }

  getQueues() {
    return [...this.queues.values()];
  }

  getQueueDefinitions(): TaskQueueDefinition[] {
    return TASK_QUEUE_DEFINITIONS.map((definition) => ({ ...definition }));
  }

  getConnection() {
    return this.redis;
  }

  getTelemetry(): NonNullable<QueueOptions['telemetry']> {
    return this.telemetry;
  }

  getPrefix() {
    return MiddlewareConfigUtil.getString(MiddlewareConfigKeys.QueuePrefix, DEFAULT_QUEUE_PREFIX);
  }

  async addJob<T = Record<string, unknown>>(name: string, data?: T, delayMs = 0) {
    const queue = this.getRequiredQueue(name);
    return this.toRecord(await queue.add(name, data ?? {}, { delay: delayMs }), queue.name);
  }

  async addRepeatableJob<T = Record<string, unknown>>(name: string, data: T, pattern: string) {
    const queue = this.getRequiredQueue(name);
    // BullMQ 5 schedules live in the same set. Reuse the existing key when
    // migrating so the previously delayed cleanup job is replaced in place.
    const existing = (await queue.getJobSchedulers()).find((scheduler) => scheduler.name === name);
    const job = await queue.upsertJobScheduler(
      existing?.key ?? name,
      { pattern },
      {
        name,
        data: withRequestHeaders(data),
        // 每次定时执行独立起链，避免将调度时的上下文沿用到之后的周期。
        opts: { removeOnComplete: true, removeOnFail: false, telemetry: { omitContext: true } },
      },
    );
    return this.toRecord(job, queue.name);
  }

  async getJob(id: string, name?: string) {
    const entries = this.getQueueEntries(name);
    for (const [, queue] of entries) {
      const job = await queue.getJob(id);
      if (job) return this.toRecord(job, queue.name);
    }
    return undefined;
  }

  async removeJob(id: string, name?: string): Promise<TaskRemoveResult> {
    const entries = this.getQueueEntries(name);
    for (const [, queue] of entries) {
      const job = await queue.getJob(id);
      if (job) {
        await job.remove();
        return {
          id,
          removed: true,
          queueName: queue.name,
        };
      }
    }
    return {
      id,
      removed: false,
    };
  }

  async close() {
    await Promise.all([...this.queues.values()].map((queue) => queue.close()));
    await this.redis.quit();
  }

  private createRedisConnection() {
    return new Redis(MiddlewareConfigUtil.getString(MiddlewareConfigKeys.QueueRedisUrl, ''), {
      lazyConnect: false,
      maxRetriesPerRequest: null,
    });
  }

  private getRequiredQueue(taskName: string) {
    const queue = this.queues.get(taskName);
    if (!queue) {
      throw new ProjectException(`不支持的任务类型：${taskName}`, 400);
    }
    return queue;
  }

  private getQueueEntries(name?: string) {
    if (name) return [[name, this.getRequiredQueue(name)] as const];
    return [...this.queues.entries()];
  }

  private async toRecord(job: Job, queueName: string): Promise<TaskRecord> {
    return {
      id: job.id,
      name: job.name,
      queueName,
      data: job.data,
      state: await job.getState(),
      attemptsMade: job.attemptsMade,
      timestamp: job.timestamp,
      delay: job.delay,
    };
  }
}
