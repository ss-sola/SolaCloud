# SolaCloud

SolaCloud 将网关、系统管理、个人创作、文件与任务、知识库和接口调用图服务组织在一个 pnpm 工作区中。应用通过 `@nest-cloud/sdk` 接入独立的 NestCloud 控制面。

| 子项目                    | 功能                               | 开发命令                |
| ------------------------- | ---------------------------------- | ----------------------- |
| `apps/gateway-service`    | 浏览器直连的 API 网关与服务发现    | `pnpm start:gateway`    |
| `apps/system-service`     | 登录、权限、账号、菜单、字典和监控 | `pnpm start:system`     |
| `apps/creation-service`   | 个人主页、随记、文章和互动作品     | `pnpm start:creation`   |
| `apps/middleware-service` | 文件上传、下载和异步任务           | `pnpm start:middleware` |
| `apps/rag-service`        | 知识库、向量检索和聊天             | `pnpm start:rag`        |
| `apps/call-graph-service` | 项目接口静态分析和运行时方法探针   | `pnpm start:call-graph` |
| `web/NestCloudWeb`        | 业务管理前端                       | `pnpm start:web`        |

[个人创作](apps/creation-service/docs/个人创作/README.md) 默认使用端口 3600。已有创作内容的环境按[升级步骤](docs/project/部署与可观测性.md#个人创作)解除两条跨服务外键。浏览器经网关访问 `/api/creation`，后台入口为 `/system/creation`。

接口调用图服务默认使用端口 3500，复用共享登录会话，部署在可信目标项目所在主机。现有系统库需安装接口调用图菜单补丁。[部署与使用](apps/call-graph-service/docs/接口调用图/部署与使用.md)

## 本地开发

在本仓库根目录运行 `pnpm run docker:build` 可构建六个后端服务和管理前端的 Linux 镜像。构建使用同级目录的 NestCloud-Sdk。注册中心在 NestCloud 仓库独立打包。单独打包、镜像标签和运行配置见[Docker 打包说明](docs/project/部署与可观测性.md#docker-镜像)。

将 `NestCloud-Sdk` 与 `SolaCloud` 放在同一父目录。使用 Node.js 24.16 或更高版本以及项目 `packageManager` 指定的 pnpm。在 SolaCloud 根目录执行以下命令。

```sh
pnpm --dir ../NestCloud-Sdk install --frozen-lockfile
pnpm --dir ../NestCloud-Sdk run build
pnpm install --frozen-lockfile
```

SDK 以本地目录包安装。修改 SDK 后先重新构建，再在 SolaCloud 运行 `pnpm install --force` 以更新安装副本。

根工作区、SDK 和前端使用 TypeScript 7。Nest CLI 通过项目内的 TypeScript 6 调用编译器 API。

启用登录的服务均须配置非空的 `SessionSecret`。同一登录域的实例共用签名密钥、Cookie 名、Redis 地址、会话前缀和过期时间。创作服务需要 `SessionRedisUrl` 来读取账号状态。其余配置见各服务的 `src/validate.config.ts`。如使用远程配置或服务发现，先启动独立的 NestCloud。

新建业务库时先执行 `sql/init.sql`，再执行 `sql/init_data.sql`。RAG 的增量补丁位于 `sql/patches/`。首次启用文件描述写重试时，无论是新库还是已有库，都要在 `middleware-service` 使用的 PostgreSQL 数据库执行同级 NestCloud 仓库的 `../NestCloud/sql/sdk/add-rpc-idempotency-record.sql`，再升级所有接收实例，最后开启调用方写重试。[部署与集成测试说明](docs/project/部署与可观测性.md)

首次部署请在执行种子脚本的同一个 PostgreSQL 会话设置 `solacloud.initial_admin_password_hash`，值由 system-service 的 `PasswordUtil.hash` 生成。省略时管理员账号需要先配置密码才可登录。模型 API 密钥按部署环境配置。

先启动 NestCloud。在控制台参照各服务的 `.env.example` 创建并发布 `<ServiceName>.jsonc`，填写数据库凭据和共享会话配置。从各应用的 `.env.example` 复制「本地启动」各段到 `.env`，填写服务名、控制面地址和启用鉴权时所需的 Token。把「配置中心」段中的业务项按部署环境填写到对应的 JSONC 配置。随后启动所需的后端和网关。使用 `http://localhost:5173` 访问管理前端，浏览器直接请求 `http://localhost:3100/api/...`。

部署时通过 `VITE_GATEWAY_ORIGIN` 设置浏览器可访问的网关地址，并在网关的 `GatewayAllowedOrigins` 中配置前端来源。[前端 API 配置](web/NestCloudWeb/docs/api/模块总览.md)

```sh
pnpm build
pnpm lint
pnpm test
pnpm tsgo
```

[项目架构与开发文档](docs/project/index.md)
