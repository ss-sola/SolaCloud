/** 编辑器协议决定渲染组件，不能由运行时字典随意扩展。 */
export const CREATION_KINDS = ['note', 'article', 'work'] as const;
export const CREATION_FORMATS = [
  'gallery',
  'video',
  'compare',
  'link',
  'html',
  'clock',
  'weights',
] as const;
export const CREATION_BLOCKS = ['text', 'image', 'video', 'html', 'work'] as const;
export const CREATION_SCOPES = ['private', 'public'] as const;
export const CREATION_LIMITS = {
  title: 100,
  nickname: 48,
  bio: 180,
  tag: 24,
  tags: 8,
  caption: 240,
  blocks: 80,
  media: 30,
  text: 30000,
  url: 2048,
  pageSize: 24,
  documentBytes: 96000,
} as const;
export const CREATION_SLUG = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export const CREATION_INITIAL = { accountId: 1, slug: 'sola', nickname: 'Sola' } as const;
export const CREATION_PERMISSION = {
  read: 'creation:read',
  write: 'creation:write',
  publish: 'creation:publish',
} as const;
