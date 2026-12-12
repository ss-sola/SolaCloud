import type { CREATION_FORMATS, CREATION_KINDS } from '../../constants/creation.constants';

export type CreationKind = (typeof CREATION_KINDS)[number];
export type WorkFormat = (typeof CREATION_FORMATS)[number];

/** 作品只保存引用。公开读取时重新检查源作品，禁止快照绕过撤回。 */
export type CreationBlock =
  | { type: 'text'; text: string }
  | { type: 'image' | 'video' | 'html'; mediaKey: string; caption?: string }
  | { type: 'work'; workId: string; caption?: string };

export interface CreationDocument {
  kind: CreationKind;
  title: string;
  tags: string[];
  blocks: CreationBlock[];
  format?: WorkFormat;
  href?: string;
}

export interface CreationIdentity {
  ownerId: number;
  shareId: string;
  version: number;
}
