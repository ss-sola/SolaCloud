import { BaseEntity } from '@nest-cloud/sdk';
import { Column, Entity } from 'typeorm';
import type { CreationDocument } from '../creation.types';

@Entity('creation_entry')
export class CreationEntry extends BaseEntity {
  @Column({ name: 'owner_id', type: 'int' })
  ownerId!: number;

  @Column({ name: 'share_id', type: 'uuid', unique: true })
  shareId!: string;

  @Column({ type: 'int', default: 1 })
  version!: number;

  /** 两份有序编辑器文档整体读写。对外投影始终排除草稿。 */
  @Column({ type: 'jsonb', nullable: true })
  draft!: CreationDocument | null;

  @Column({ type: 'jsonb', nullable: true })
  published!: CreationDocument | null;

  @Column({ name: 'is_public', type: 'boolean', default: false })
  isPublic!: boolean;

  @Column({ name: 'published_at', type: 'timestamp', nullable: true })
  publishedAt!: Date | null;
}
