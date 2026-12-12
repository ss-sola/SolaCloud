export interface AccountAccess {
  id: number;
  isEnabled: boolean;
  deletedAt?: Date | null;
}

interface SharedStore {
  getKeyPrefix(): string;
  getRedisClient(): {
    hget(key: string, field: string): Promise<string | null>;
    hset(key: string, fields: Record<string, string>): Promise<number>;
  };
}

/** 业务服务只读 enabled，身份提供方负责发布账号可用状态。 */
export declare class AccountAccessIndex {
  constructor(sessionStore: SharedStore);
  enabled(accountId: number): Promise<boolean>;
  publish(accounts: readonly AccountAccess[]): Promise<void>;
}

/** 在 SDK 会话、权限守卫之后校验账号当前是否启用。 */
export declare abstract class AccountAccessGuard {
  protected constructor(
    context: { getReq(): unknown; getCurrentAccount(): { accountId: number } },
    Exception: new (message: string, code: number) => Error,
  );
  enabled(accountId: number): Promise<boolean>;
  canActivate(): Promise<boolean>;
}
