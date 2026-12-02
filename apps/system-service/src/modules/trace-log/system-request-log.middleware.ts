import { Logger } from '@nestjs/common';
import { HttpTraceLog } from '@solacloud/http-trace-log';
import type { RequestHandler } from 'express';

export class SystemRequestLog {
  static readonly observe: RequestHandler = HttpTraceLog.observe(new Logger(SystemRequestLog.name));
}
