# AGENTS

## 适用范围

- 本文件只维护 `apps/middleware-service` 的专属约束。
- 通用工程约束继续遵守仓库根目录 `AGENTS.md`。

## 文件能力约束

- 文件上传元数据入库时只存相对存储路径，禁止把域名、协议、网关前缀等部署相关完整 URL 固化到数据库。
- 返回给前端的文件访问字段必须统一组装完整路径，下载使用 `url`，预览统一使用 `previewUrl`。

## BullMQ 上下文传递约束

- `TaskQueueService` 统一创建 BullMQ Queue 和遥测实例。Queue 和 Worker 使用同一实例配置原生 `telemetry`，由 BullMQ 保存和恢复链路元数据。
- 业务可通过 `TaskQueueService.getQueue(name)` 获取 Queue 并直接调用 `queue.add(name, data)`。队列统一补充重试、退避及业务 RPC 所需请求头。业务不得手动注入链路标识或捕获请求头。
- Worker 处理函数通过 `createWorkerHandler` 恢复业务 RPC 所需请求头。新任务复用 BullMQ 消费 span，旧任务沿用已有的传播头。跨服务调用统一使用 `RagServiceClient` 等 SDK 客户端。
