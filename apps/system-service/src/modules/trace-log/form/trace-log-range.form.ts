import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { TRACE_LOG_JOB_PATTERN } from '../../../constants/trace-log.constants';
import type { TraceLogScope } from '../trace-log.types';

function toEpochMs(value: unknown): unknown {
  return typeof value === 'string' && /^\d+(?![\s\S])/.test(value) ? Number(value) : value;
}

export class TraceLogRangeForm implements TraceLogScope {
  @IsOptional()
  @Matches(TRACE_LOG_JOB_PATTERN, { message: '日志来源格式无效' })
  job?: string;

  @IsOptional()
  @Transform(({ obj, key }) => toEpochMs(obj[key]))
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  startAtMs?: number;

  @IsOptional()
  @Transform(({ obj, key }) => toEpochMs(obj[key]))
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  endAtMs?: number;
}
