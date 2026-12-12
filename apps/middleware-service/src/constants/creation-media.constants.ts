/** 与公开附件目录互斥，不通过 serve-static 暴露。 */
export const CREATION_MEDIA = {
  root: 'var/creation-media',
  htmlBytes: 1024 * 1024,
  headerBytes: 48,
  maxKeys: 30,
  read: 'creation:read',
  write: 'creation:write',
  preview: '/api/file/creation/preview',
} as const;
