import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageCommon } from '@nest-cloud/sdk';
import {
  CREATION_BLOCKS,
  CREATION_FORMATS,
  CREATION_KINDS,
  CREATION_LIMITS as LIMIT,
  CREATION_SCOPES,
  CREATION_SLUG,
} from '../../../constants/creation.constants';
import type { CreationKind, WorkFormat } from '../creation.types';

export class CreationSlugForm {
  @IsString()
  @Matches(CREATION_SLUG)
  slug!: string;
}

export class CreationProfileForm extends CreationSlugForm {
  @IsString()
  @MaxLength(LIMIT.nickname)
  @Matches(/\S/)
  nickname!: string;

  @IsString()
  @MaxLength(LIMIT.bio)
  bio!: string;
}

export class CreationItemForm {
  @IsUUID(4)
  id!: string;
}

export class CreationVersionForm extends CreationItemForm {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}

export class CreationVisibilityForm extends CreationVersionForm {
  @IsIn(CREATION_SCOPES)
  visibility!: (typeof CREATION_SCOPES)[number];
}

export class CreationFilterForm extends PageCommon {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  override pageNum = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(LIMIT.pageSize)
  override pageSize = 10;

  @IsOptional()
  @IsIn(CREATION_KINDS)
  kind?: CreationKind;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  keyword?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMIT.tag)
  tag?: string;
}

export class CreationPublicFeedForm extends CreationFilterForm {
  @Matches(CREATION_SLUG)
  slug!: string;
}

export class CreationOwnerFeedForm extends CreationFilterForm {
  @IsOptional()
  @IsIn(['draft', 'published'])
  view?: 'draft' | 'published';
}

export class CreationMediaForm {
  @IsUUID(4)
  mediaKey!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  ownerId!: number;
}

class CreationBlockForm {
  @IsIn(CREATION_BLOCKS)
  type!: (typeof CREATION_BLOCKS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(LIMIT.text)
  text?: string;

  @IsOptional()
  @IsUUID(4)
  mediaKey?: string;

  @IsOptional()
  @IsUUID(4)
  workId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(LIMIT.caption)
  caption?: string;
}

export class CreationDocumentForm {
  @IsIn(CREATION_KINDS)
  kind!: CreationKind;

  @IsString()
  @MaxLength(LIMIT.title)
  title!: string;

  @IsOptional()
  @IsIn(CREATION_FORMATS)
  format?: WorkFormat;

  @IsOptional()
  @IsString()
  @MaxLength(LIMIT.url)
  href?: string;

  @IsArray()
  @ArrayMaxSize(LIMIT.tags)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(LIMIT.tag, { each: true })
  tags!: string[];

  @IsArray()
  @ArrayMaxSize(LIMIT.blocks)
  @ValidateNested({ each: true })
  @Type(() => CreationBlockForm)
  blocks!: CreationBlockForm[];
}

export class CreationSaveForm {
  @IsOptional()
  @IsUUID(4)
  id?: string;

  @IsInt()
  @Min(0)
  version!: number;

  @IsDefined()
  @ValidateNested()
  @Type(() => CreationDocumentForm)
  document!: CreationDocumentForm;
}

export class CreationReleaseForm extends CreationSaveForm {
  @IsIn(CREATION_SCOPES)
  visibility!: (typeof CREATION_SCOPES)[number];
}
