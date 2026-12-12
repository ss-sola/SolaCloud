import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsUUID,
  Min,
} from 'class-validator';
import { CREATION_MEDIA } from '../../../constants/creation-media.constants';

export class CreationMediaQueryForm {
  @IsUUID(4)
  mediaKey!: string;
}

export class CreationMediaLookupForm {
  @IsInt()
  @Min(1)
  ownerId!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(CREATION_MEDIA.maxKeys)
  @ArrayUnique()
  @IsUUID(4, { each: true })
  keys!: string[];
}
