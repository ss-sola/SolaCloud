import { DatabaseConfig } from '@nest-cloud/sdk';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ArrayNotEmpty,
  IsArray,
  IsUrl,
  Matches,
  Min,
} from 'class-validator';
import { TRACE_LOG_JOB_PATTERN } from './constants/trace-log.constants';

/** system-service 配置校验。继承 DatabaseConfig，额外校验 RegistryUrl。 */
export class SystemServiceConfig extends DatabaseConfig {
  @IsArray()
  @ArrayNotEmpty()
  @IsUrl({ require_tld: false }, { each: true })
  RegistryUrl!: string[];

  @IsString()
  @IsOptional()
  TrustedProxyIps?: string;

  @IsString()
  @IsOptional()
  SessionRedisUrl?: string;

  @IsString()
  @IsNotEmpty()
  SessionSecret!: string;

  @IsString()
  @IsOptional()
  SessionCookieName?: string;

  @IsInt()
  @Min(60000)
  @IsOptional()
  SessionTtlMs?: number;

  @IsString()
  @IsOptional()
  SessionKeyPrefix?: string;

  @IsString()
  @IsOptional()
  SessionSameSite?: string;

  @Transform(({ value }) => {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return value;
  })
  @IsBoolean()
  @IsOptional()
  SessionSecure?: boolean | string;

  @IsString()
  @IsOptional()
  AccountAvatarUploadUrl?: string;

  @IsString()
  @IsOptional()
  AccountAvatarUploadScene?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value))
  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
    disallow_auth: true,
  })
  TraceLogLokiUrl?: string;

  @Transform(({ value }) => (typeof value === 'string' ? JSON.parse(value) : value))
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @Matches(TRACE_LOG_JOB_PATTERN, { each: true })
  TraceLogJobs?: string[];
}
