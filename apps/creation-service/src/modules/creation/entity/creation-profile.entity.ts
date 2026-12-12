import { BaseEntity } from '@nest-cloud/sdk';
import { Column, Entity } from 'typeorm';
import { CREATION_LIMITS } from '../../../constants/creation.constants';

@Entity('creation_profile')
export class CreationProfile extends BaseEntity {
  @Column({ name: 'account_id', type: 'int', unique: true })
  accountId!: number;

  @Column({ type: 'varchar', length: 40, unique: true })
  slug!: string;

  @Column({ type: 'varchar', length: CREATION_LIMITS.nickname })
  nickname!: string;

  @Column({ type: 'varchar', length: CREATION_LIMITS.bio })
  bio!: string;
}
