import { BaseEntity } from '@nest-cloud/sdk';
import { Column, Entity } from 'typeorm';

@Entity('middleware_creation_media')
export class CreationMedia extends BaseEntity {
  @Column({ name: 'media_key', type: 'uuid', unique: true })
  mediaKey!: string;

  @Column({ name: 'owner_id', type: 'int' })
  ownerId!: number;

  @Column({ name: 'storage_path', type: 'varchar', length: 512, unique: true })
  storagePath!: string;

  @Column({ name: 'mime_type', type: 'varchar', length: 64 })
  mimeType!: string;

  @Column({ type: 'int' })
  size!: number;
}
