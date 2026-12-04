import {
  AfterApplicationBootstrap,
  ContextService,
  TraceMethod,
  type ResponseUtil,
} from '@nest-cloud/sdk';
import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Worker, type Job, type WorkerOptions } from 'bullmq';
import { createHash } from 'node:crypto';
import { MiddlewareConfigKeys } from '../../../config-keys';
import { MiddlewareConfigUtil } from '../../../utils/middleware-config.util';
import {
  RagServiceClient,
  type AttachmentDescribeInput,
  type AutoVectorizeForm,
} from '../../../client/rag-service.client';
import {
  DEFAULT_QUEUE_CLEANUP_CRON,
  DEFAULT_QUEUE_DEFAULT_CONCURRENCY,
  TASK_UPLOAD_CLEANUP_JOB_NAME,
  TASK_UPLOAD_CLEANUP_QUEUE_NAME,
  ATTACHMENT_VECTORIZE_QUEUE_NAME,
  ATTACHMENT_VECTORIZE_COMPLETE_JOB_NAME,
  ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME,
} from '../task.constants';
import { TaskQueueService } from './task-queue.service';
import { DEFAULT_UPLOAD_TEMP_TTL_MS } from '../../file/file.constants';
import { FileService } from '../../file/service/file.service';
import { FileUploadSessionService } from '../../file/service/file-upload-session.service';

type TaskJob<Data extends object = object> = Job<Data & { _headers?: Record<string, string> }>;

/** 在原生消费 span 中恢复业务 RPC 所需请求头。旧任务沿用原有传播头。 */
function createWorkerHandler<Data extends object>(fn: (job: TaskJob<Data>) => Promise<unknown>) {
  return (job: TaskJob<Data>) =>
    ContextService.withQueueJob(
      job.data?._headers,
      () => fn(job),
      Boolean(job.opts?.telemetry?.metadata),
    );
}

@Injectable()
export class TaskWorkerService implements AfterApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TaskWorkerService.name);
  private readonly workers: Worker[] = [];

  constructor(
    private readonly taskQueueService: TaskQueueService,
    private readonly fileService: FileService,
    private readonly fileUploadSessionService: FileUploadSessionService,
    private readonly ragServiceClient: RagServiceClient,
  ) {}

  async afterApplicationBootstrap() {
    await this.taskQueueService.addRepeatableJob(
      TASK_UPLOAD_CLEANUP_JOB_NAME,
      {
        ttlMs: MiddlewareConfigUtil.getNumber(
          MiddlewareConfigKeys.UploadTempTtlMs,
          DEFAULT_UPLOAD_TEMP_TTL_MS,
        ),
      },
      MiddlewareConfigUtil.getString(
        MiddlewareConfigKeys.QueueCleanupCron,
        DEFAULT_QUEUE_CLEANUP_CRON,
      ),
    );
    this.createUploadCleanupWorker(
      MiddlewareConfigUtil.getNumber(
        MiddlewareConfigKeys.QueueDefaultConcurrency,
        DEFAULT_QUEUE_DEFAULT_CONCURRENCY,
      ),
    );
    this.createVectorizeWorker(
      MiddlewareConfigUtil.getNumber(MiddlewareConfigKeys.AttachmentVectorizeConcurrency, 5),
    );
    this.createDescriptionCompleteWorker(
      MiddlewareConfigUtil.getNumber(MiddlewareConfigKeys.AttachmentVectorizeConcurrency, 5),
    );
  }

  async onModuleDestroy() {
    await Promise.all(this.workers.map((worker) => worker.close()));
    await this.taskQueueService.close();
  }

  private workerOptions(concurrency: number): WorkerOptions {
    return {
      connection: this.taskQueueService.getConnection(),
      prefix: this.taskQueueService.getPrefix(),
      telemetry: this.taskQueueService.getTelemetry(),
      concurrency,
    };
  }

  private createUploadCleanupWorker(concurrency: number) {
    const worker = new Worker(
      TASK_UPLOAD_CLEANUP_QUEUE_NAME,
      createWorkerHandler(async () => ({
        files: this.fileService.cleanupExpiredTemporaryFiles(),
        sessions: this.fileUploadSessionService.cleanupExpiredUploadSessions(),
      })),
      this.workerOptions(concurrency),
    );

    worker.on('failed', (job, error) => {
      this.logger.error(
        `Task failed: queue=${TASK_UPLOAD_CLEANUP_QUEUE_NAME} job=${job?.name ?? 'unknown'} - ${error.message}`,
        error.stack,
      );
    });

    this.workers.push(worker);
  }

  private createVectorizeWorker(concurrency: number) {
    const worker = new Worker(
      ATTACHMENT_VECTORIZE_QUEUE_NAME,
      createWorkerHandler((job: TaskJob<AttachmentDescribeInput>) => this.describeAttachment(job)),
      this.workerOptions(concurrency),
    );

    worker.on('failed', (job, error) => {
      this.logger.error(
        `Task failed: queue=${ATTACHMENT_VECTORIZE_QUEUE_NAME} job=${job?.name ?? 'unknown'} - ${error.message}`,
        error.stack,
      );
    });

    this.workers.push(worker);
  }

  @TraceMethod({
    input: (job: TaskJob<AttachmentDescribeInput>) => ({ fileId: job.data.fileId }),
    output: (result: ResponseUtil<string>) => ({ hasDescription: Boolean(result.data) }),
  })
  private async describeAttachment(job: TaskJob<AttachmentDescribeInput>) {
    const { fileId, fileUrl, mimeType, fileName } = job.data;
    // BullMQ 保留 job 创建时间和 ID。重投沿用同一步骤身份，新 job 产生新身份。
    const operationKey = createHash('sha256')
      .update(JSON.stringify([job.queueQualifiedName, job.id, job.timestamp, job.name]))
      .digest('hex');
    const result = await ContextService.withOperationKey(operationKey, () =>
      this.ragServiceClient.describeAttachment({ fileId, fileUrl, mimeType, fileName }),
    );
    if (result.data) {
      const queue = this.taskQueueService.getQueue(ATTACHMENT_VECTORIZE_COMPLETE_JOB_NAME);
      await queue.add(ATTACHMENT_VECTORIZE_COMPLETE_JOB_NAME, {
        fileId,
        fileUrl,
        mimeType,
        fileName,
        description: result.data,
      });
    }
    return result;
  }

  private createDescriptionCompleteWorker(concurrency: number) {
    const worker = new Worker(
      ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME,
      createWorkerHandler((job: TaskJob<AutoVectorizeForm>) => this.vectorizeAttachment(job)),
      this.workerOptions(concurrency),
    );

    worker.on('failed', (job, error) => {
      this.logger.error(
        `Task failed: queue=${ATTACHMENT_VECTORIZE_COMPLETE_QUEUE_NAME} job=${job?.name ?? 'unknown'} - ${error.message}`,
        error.stack,
      );
    });

    this.workers.push(worker);
  }

  @TraceMethod({
    input: (job: TaskJob<AutoVectorizeForm>) => ({ fileId: job.data.fileId }),
    output: (result: ResponseUtil<boolean>) => ({ vectorized: result.data === true }),
  })
  private async vectorizeAttachment(job: TaskJob<AutoVectorizeForm>) {
    const { fileId, fileUrl, mimeType, fileName, description } = job.data;
    return this.ragServiceClient.autoVectorize({
      fileId,
      fileUrl,
      mimeType,
      fileName,
      description,
    });
  }
}
