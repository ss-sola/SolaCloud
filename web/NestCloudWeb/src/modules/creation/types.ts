export const kinds = { note: '随记', article: '文章', work: '作品' } as const;
export const formats = {
  gallery: '摄影集',
  video: '短片',
  compare: '滑动对比',
  link: '项目链接',
  html: '交互页面',
  clock: '山色时钟',
  weights: '权重实验室',
} as const;
export type CreationKind = keyof typeof kinds;
export type WorkFormat = keyof typeof formats;
export type Visibility = 'private' | 'public';
export type AssetKind = 'image' | 'video' | 'html';
export interface TextBlock {
  type: 'text';
  text: string;
}
export interface MediaBlock {
  type: AssetKind;
  mediaKey: string;
  caption?: string;
}
export interface WorkBlock {
  type: 'work';
  workId: string;
  caption?: string;
}
export type Block = TextBlock | MediaBlock | WorkBlock | { type: 'unavailable' };

export interface CreationDocument {
  kind: CreationKind;
  title: string;
  format?: WorkFormat;
  href?: string;
  tags: string[];
  blocks: Block[];
}

export interface Profile {
  nickname: string;
  slug: string;
  bio: string;
}

export interface Entry {
  id: string;
  document: CreationDocument;
  publishedAt: string | null;
  version?: number;
  updatedAt?: string;
  isPublic?: boolean;
  hasDraft?: boolean;
}

export type Works = Record<string, CreationDocument>;
export interface Feed {
  list: Entry[];
  works: Works;
  total: number;
  pageNum: number;
  pageSize: number;
  profile?: Profile;
  draftCount?: number;
}
export interface ItemResult {
  item: Entry;
  profile?: Profile;
  works: Works;
}
export interface Filter {
  kind?: CreationKind;
  tag?: string;
  keyword?: string;
  view?: 'draft' | 'published';
}
export interface Saved {
  id: string;
  version: number;
}
export interface DraftRequest {
  document: CreationDocument;
  id?: string;
  version: number;
}
export interface AuthorProfile {
  profile: Profile;
  canWrite: boolean;
  canPublish: boolean;
}
export const mediaAccept = {
  image: 'image/jpeg,image/png,image/webp,image/gif',
  video: 'video/mp4,video/webm',
  html: '.html,.htm',
} as const;
export const limits = {
  files: 30,
  blocks: 80,
  tags: 8,
  tag: 24,
  title: 100,
  caption: 240,
  text: 30000,
  draftDelayMs: 1100,
  pageSize: 10,
  bytes: 100 * 1024 * 1024,
  htmlBytes: 1024 * 1024,
  documentBytes: 96000,
} as const;
