import { TraceLogger } from '@nest-cloud/sdk';
import { HttpTraceLog } from '@solacloud/http-trace-log';
import type { RequestHandler } from 'express';

export class SystemRequestLog {
  static readonly observe: RequestHandler = HttpTraceLog.observe(
    new TraceLogger(SystemRequestLog.name),
  );
}
