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
  Min,
} from 'class-validator';

/** 创作库和共享会话分别配置，服务发现由 SDK 管理。 */
export class CreationServiceConfig extends DatabaseConfig {
  @IsArray()
  @ArrayNotEmpty()
  @IsUrl({ require_tld: false }, { each: true })
  RegistryUrl!: string[];

  @IsString()
  @IsNotEmpty()
  SessionRedisUrl!: string;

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
}
