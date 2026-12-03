import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { TraceLogTimeRange } from '../trace-log.types';

function toEpochMs(value: unknown): unknown {
  return typeof value === 'string' && /^\d+(?![\s\S])/.test(value) ? Number(value) : value;
}

export class TraceLogRangeForm implements TraceLogTimeRange {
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
