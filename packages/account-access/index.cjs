'use strict';

// 独立于会话键空间。共享相同登录域的服务只交换账号 ID 和启停状态。
class AccountAccessIndex {
  constructor(sessionStore) {
    this.client = sessionStore.getRedisClient();
    this.key = 'solacloud:account-access:v1:' + sessionStore.getKeyPrefix();
  }

  async enabled(accountId) {
    return (await this.client.hget(this.key, String(accountId))) === '1';
  }

  async publish(accounts) {
    if (!accounts.length) return;
    const entries = accounts.map(({ id, isEnabled, deletedAt }) => [
      String(id),
      isEnabled && !deletedAt ? '1' : '0',
    ]);
    await this.client.hset(this.key, Object.fromEntries(entries));
  }
}

/** 复用 SDK 注入的当前请求会话存储，公开阅读不需要创建登录会话。 */
class AccountAccessGuard {
  // 应用的 SDK 实例持有请求上下文，工作区依赖的不同副本不共享 AsyncLocalStorage。
  constructor(context, Exception) {
    this.context = context;
    this.Exception = Exception;
  }

  async enabled(accountId) {
    try {
      const index = new AccountAccessIndex(this.context.getReq().sessionStore);
      return await index.enabled(accountId);
    } catch {
      throw new this.Exception('账号状态暂时无法验证', 503);
    }
  }

  async canActivate() {
    if (!(await this.enabled(this.context.getCurrentAccount().accountId))) {
      throw new this.Exception('当前账号暂不可用', 403);
    }
    return true;
  }
}

module.exports = { AccountAccessIndex, AccountAccessGuard };
