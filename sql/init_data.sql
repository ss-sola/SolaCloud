-- ============================================
-- 初始化数据脚本
-- 管理员凭据和模型 API 密钥由部署环境提供
-- 生成时间: 2026-07-03
-- ============================================

-- =======================
-- 来源: sys_account.sql
-- =======================
INSERT INTO public.sys_account (id, create_user, update_user, account_name, display_name, avatar_url, password_hash, is_enabled, failed_login_count, locked_until, last_login_at, status_version, remark, created_at, updated_at, deleted_at) VALUES (1, null, null, 'admin', '管理员', null, coalesce(current_setting('solacloud.initial_admin_password_hash', true), ''), true, 0, null, null, 1, null, '2026-06-18 16:33:30.884774', '2026-07-03 03:56:25.656769', null);

-- =======================
-- 来源: sys_role.sql
-- =======================
INSERT INTO public.sys_role (id, create_user, update_user, code, name, description, is_enabled, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 'system-admin', '系统管理员', '默认系统管理员角色', true, '2026-06-18 16:33:30.886841', '2026-06-18 16:33:30.886841', null);

-- =======================
-- 来源: sys_account_role.sql
-- =======================
INSERT INTO public.sys_account_role (id, create_user, update_user, account_id, role_id, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 1, 1, '2026-06-18 16:33:30.893579', '2026-06-18 16:33:30.893579', null);

-- =======================
-- 来源: sys_permission.sql
-- =======================
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 'system:manage', '系统管理', 'platform', '系统管理分组权限', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (13, 1, 1, 'system:dictionary:manage', '字典管理', 'resource', '维护系统字典', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (14, 1, 1, 'system:menu-route:manage', '菜单管理', 'resource', '维护系统菜单路由', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (16, 1, 1, 'system:notification:manage', '通知公告管理', 'resource', '维护公告与站内信', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (18, 1, 1, 'system:permission:manage', '权限码管理', 'identity', '维护权限码中心', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (19, 1, 1, 'system:role:manage', '角色管理', 'identity', '维护角色中心', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (20, 1, 1, 'system:account:manage', '管理账号', 'identity', '维护管理账号与角色绑定', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (21, 1, 1, 'system:monitor:online-user:query', '在线用户监控查询', 'monitor', '查询当前实例在线用户会话', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (22, 1, 1, 'system:monitor:online-user:kick', '在线用户踢人下线', 'monitor', '踢出在线用户并销毁其会话', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (23, 1, 1, 'system:monitor:service:query', '服务监控查询', 'monitor', '查询服务 CPU、内存、磁盘和服务器信息', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (24, 1, 1, 'system:login-log:query', '登录日志查询', 'audit', '查询登录与安全事件日志', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (25, 1, 1, 'system:operation-log:query', '操作日志查询', 'audit', '查询操作日志', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description, is_enabled, created_at, updated_at, deleted_at) VALUES (26, 1, 1, 'system:attachment:manage', '附件管理', 'resource', '管理系统附件，支持上传、预览和删除', true, '2026-06-18 16:33:30.888469', '2026-06-18 16:33:30.888469', null);

-- =======================
-- 来源: sys_role_permission.sql
-- =======================
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 1, 1, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (13, 1, 1, 1, 13, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (14, 1, 1, 1, 14, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (16, 1, 1, 1, 16, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (18, 1, 1, 1, 18, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (19, 1, 1, 1, 19, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (20, 1, 1, 1, 20, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (21, 1, 1, 1, 21, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (22, 1, 1, 1, 22, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (23, 1, 1, 1, 23, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (24, 1, 1, 1, 24, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (25, 1, 1, 1, 25, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id, created_at, updated_at, deleted_at) VALUES (26, 1, 1, 1, 26, '2026-06-18 16:33:30.890829', '2026-06-18 16:33:30.890829', null);

-- =======================
-- 来源: sys_dict_namespace.sql
-- =======================
INSERT INTO public.sys_dict_namespace (id, create_user, update_user, namespace, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 'common', '通用字典', '通用默认命名空间', true, '2026-06-18 16:33:30.894988', '2026-06-18 16:33:30.894988', null);
INSERT INTO public.sys_dict_namespace (id, create_user, update_user, namespace, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (2, 1, 1, 'system', '系统字典', 'system 默认命名空间', true, '2026-06-18 16:33:30.894988', '2026-06-18 16:33:30.894988', null);

-- =======================
-- 来源: sys_dict_aggregate.sql
-- =======================
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (1, null, null, 'common', 'enabled-state', '启停状态', null, true, '2026-06-18 16:33:30.896441', '2026-06-18 16:33:30.896441', null);
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (2, null, null, 'common', 'success-state', '成功状态', null, true, '2026-06-18 16:33:30.896441', '2026-06-18 16:33:30.896441', null);
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (3, null, null, 'common', 'permission.group', '权限分组', null, true, '2026-06-18 16:33:30.896441', '2026-06-18 16:33:30.896441', null);
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (5, null, null, 'system', 'embedding', '向量化配置', 'Embedding 模型、维度、分片、检索参数', true, '2026-06-21 09:44:42.634035', '2026-06-21 09:44:42.634035', null);
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (6, null, null, 'system', 'multimodal', '多模态模型', '给文件生成描述', true, '2026-06-28 10:22:31.484602', '2026-06-28 10:22:31.484602', null);
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (7, 1, 1, 'system', 'chat2', 'deepseek', 'deepseek模型配置', true, '2026-07-02 14:35:54.517029', '2026-07-02 14:37:19.082725', null);
INSERT INTO public.sys_dict_aggregate (id, create_user, update_user, namespace, aggregate_key, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (4, null, 1, 'system', 'chat-llm', 'Chat AI 配置', 'LLM 模型、地址、API Key', true, '2026-06-21 09:44:42.574239', '2026-07-02 14:38:05.185426', null);

-- =======================
-- 来源: sys_dict_item.sql
-- =======================
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 'common', 'enabled-state', 'true', 'true', '启用', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (2, 1, 1, 'common', 'enabled-state', 'false', 'false', '停用', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (3, 1, 1, 'common', 'success-state', 'true', 'true', '成功', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (4, 1, 1, 'common', 'success-state', 'false', 'false', '失败', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (5, 1, 1, 'common', 'permission.group', 'platform', '"platform"', '平台', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (6, 1, 1, 'common', 'permission.group', 'resource', '"resource"', '基础资源', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (7, 1, 1, 'common', 'permission.group', 'identity', '"identity"', '身份权限', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (8, 1, 1, 'common', 'permission.group', 'audit', '"audit"', '运行审计', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (12, 1, 1, 'system', 'chat-llm', 'baseUrl', '"https://apihub.agnes-ai.com/v1"', '服务地址', 'LLM 服务地址，留空使用 OpenAI 官方', true, '2026-06-21 09:44:42.614301', '2026-07-02 14:37:50.395210', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (11, 1, 1, 'system', 'chat-llm', 'model', '"agnes-2.0-flash"', '模型名称', 'OpenAI 兼容的模型标识', true, '2026-06-21 09:44:42.614301', '2026-07-02 14:38:03.955567', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (9, 1, 1, 'common', 'permission.group', 'monitor', '"monitor"', '系统监控', null, true, '2026-06-18 16:33:30.898138', '2026-06-18 16:33:30.898138', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (18, 1, 1, 'system', 'embedding', 'chunkSize', '1000', '分片大小', '文档分片字符数', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:44:42.657068', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (19, 1, 1, 'system', 'embedding', 'chunkOverlap', '200', '分片重叠', '相邻分片重叠字符数', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:44:42.657068', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (20, 1, 1, 'system', 'embedding', 'retrievalTopK', '5', '检索 Top K', '向量检索返回最相关数量', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:44:42.657068', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (16, 1, 1, 'system', 'embedding', 'baseUrl', '"http://localhost:11434/v1"', 'Embedding 服务地址', '留空使用 OpenAI 官方', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:55:23.372692', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (17, 1, 1, 'system', 'embedding', 'apiKey', '""', 'Embedding API Key', '留空则使用环境变量', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:55:39.070916', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (14, 1, 1, 'system', 'embedding', 'model', '"bge-m3"', 'Embedding 模型', '向量化模型标识', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:55:56.991211', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (15, 1, 1, 'system', 'embedding', 'dimension', '1024', '向量维度', '输出向量维度', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:56:21.081810', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (21, 1, 1, 'system', 'embedding', 'retrievalScoreThreshold', '0.5', '相似度阈值', '低于此分数的结果将被过滤', true, '2026-06-21 09:44:42.657068', '2026-06-21 09:56:32.565677', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (22, 1, 1, 'system', 'multimodal', 'model', '"agnes-2.0-flash"', '模型名称', null, true, '2026-06-28 10:23:04.022866', '2026-06-28 10:23:04.022866', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (23, 1, 1, 'system', 'multimodal', 'baseUrl', '"https://apihub.agnes-ai.com/v1"', '服务地址', null, true, '2026-06-28 10:23:30.711451', '2026-06-28 10:23:30.711451', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (24, 1, 1, 'system', 'multimodal', 'apiKey', '""', 'API Key', null, true, '2026-06-28 10:23:58.758854', '2026-06-28 10:23:58.758854', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (25, 1, 1, 'system', 'chat2', 'apiKey', '""', 'API Key', null, true, '2026-07-02 14:36:22.771427', '2026-07-02 14:36:22.771427', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (26, 1, 1, 'system', 'chat2', 'baseUrl', '"https://api.deepseek.com"', '服务地址', null, true, '2026-07-02 14:36:42.788665', '2026-07-02 14:36:42.788665', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (27, 1, 1, 'system', 'chat2', 'model', '"deepseek-chat"', '模型名称', null, true, '2026-07-02 14:37:18.116758', '2026-07-02 14:37:18.116758', null);
INSERT INTO public.sys_dict_item (id, create_user, update_user, namespace, aggregate_key, dict_key, value, label, description, is_enabled, created_at, updated_at, deleted_at) VALUES (13, 1, 1, 'system', 'chat-llm', 'apiKey', '""', 'API Key', 'API 密钥，留空从环境变量获取', true, '2026-06-21 09:44:42.614301', '2026-07-02 14:37:33.158224', null);

-- =======================
-- 来源: sys_menu_route.sql
-- =======================
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (2, 1, 1, 'system-resource-group', '基础资源', null, 1, null, 'system-resource-group', 1, true, true, false, false, 'system', '2026-06-18 16:33:30.902031', '2026-06-18 16:33:30.902031', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (3, 1, 1, 'system-access-group', '身份权限', null, 1, null, 'system-access-group', 2, true, true, false, false, 'system', '2026-06-18 16:33:30.902964', '2026-06-18 16:33:30.902964', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (4, 1, 1, 'system-observe-group', '运行与审计', null, 1, null, 'system-observe-group', 3, true, true, false, false, 'system', '2026-06-18 16:33:30.903818', '2026-06-18 16:33:30.903818', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (5, 1, 1, 'system-monitor-group', '系统监控', null, 1, null, 'system-monitor-group', 4, true, true, false, false, 'system', '2026-06-18 16:33:30.904884', '2026-06-18 16:33:30.904884', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (6, 1, 1, 'dictionary-namespace-page', '命名空间管理', 'dictionary-namespace', 2, null, 'dictionary-namespace', 1, true, false, false, false, 'system', '2026-06-18 16:33:30.905586', '2026-06-18 16:33:30.905586', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (7, 1, 1, 'dictionary-page', '字典管理', 'dictionary', 2, null, 'dictionary', 2, true, false, false, false, 'system', '2026-06-18 16:33:30.906442', '2026-06-18 16:33:30.906442', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (8, 1, 1, 'menu-route-page', '菜单管理', 'menu-route', 2, null, 'menu-route', 3, true, false, false, false, 'system', '2026-06-18 16:33:30.907345', '2026-06-18 16:33:30.907345', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (10, 1, 1, 'notification-page', '通知公告', 'notification', 2, null, 'notification', 5, true, false, false, false, 'system', '2026-06-18 16:33:30.908862', '2026-06-18 16:33:30.908862', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (12, 1, 1, 'attachment-page', '附件管理', 'attachment', 2, null, 'attachment', 7, true, false, false, false, 'system', '2026-06-18 16:33:30.910404', '2026-06-18 16:33:30.910404', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (13, 1, 1, 'permission-page', '权限码管理', 'permission', 3, null, 'permission', 1, true, false, false, false, 'system', '2026-06-18 16:33:30.911284', '2026-06-18 16:33:30.911284', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (14, 1, 1, 'role-page', '角色管理', 'role', 3, null, 'role', 2, true, false, false, false, 'system', '2026-06-18 16:33:30.912073', '2026-06-18 16:33:30.912073', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (15, 1, 1, 'account-page', '管理账号', 'account', 3, null, 'account', 3, true, false, false, false, 'system', '2026-06-18 16:33:30.913110', '2026-06-18 16:33:30.913110', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (16, 1, 1, 'login-log-page', '登录日志', 'login-log', 4, null, 'login-log', 1, true, false, false, false, 'system', '2026-06-18 16:33:30.913960', '2026-06-18 16:33:30.913960', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (17, 1, 1, 'operation-log-page', '操作日志', 'operation-log', 4, null, 'operation-log', 2, true, false, false, false, 'system', '2026-06-18 16:33:30.914731', '2026-06-18 16:33:30.914731', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (18, 1, 1, 'online-user-monitor-page', '在线用户监控', 'online-user-monitor', 5, null, 'online-user-monitor', 1, true, false, false, false, 'system', '2026-06-18 16:33:30.915760', '2026-06-18 16:33:30.915760', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (19, 1, 1, 'service-monitor-page', '服务监控', 'service-monitor', 5, null, 'service-monitor', 2, true, false, false, false, 'system', '2026-06-18 16:33:30.916480', '2026-06-18 16:33:30.916480', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (24, 1, 1, 'rag-root', 'AI 助手', null, null, null, 'rag', 3, true, true, false, false, 'rag', '2026-06-18 16:33:30.920429', '2026-06-18 16:33:30.920429', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (26, 1, 1, 'rag-knowledge-page', '知识库管理', 'rag-knowledge', 24, null, 'rag-knowledge', 2, true, false, false, false, 'rag', '2026-06-18 16:33:30.922168', '2026-06-18 16:33:30.922168', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (1, 1, 1, 'system-management', '系统管理', null, null, null, 'system-management', 10, true, true, false, false, 'system', '2026-06-18 16:33:30.900266', '2026-06-18 16:47:09.149143', null);
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, redirect, icon, sort, is_enabled, is_group, hide_header, hide_route, route_root, created_at, updated_at, deleted_at) VALUES (25, 1, 1, 'rag-chat-page', 'AI 对话', 'rag-chat', 24, null, 'rag-chat', 1, true, false, true, false, 'rag', '2026-06-18 16:33:30.921304', '2026-06-20 01:55:48.062762', null);

-- =======================
-- 来源: sys_menu_route_permission.sql
-- =======================
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (2, 1, 1, 6, 13, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (3, 1, 1, 7, 13, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (4, 1, 1, 8, 14, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (6, 1, 1, 10, 16, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (8, 1, 1, 12, 26, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (9, 1, 1, 13, 18, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (10, 1, 1, 14, 19, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (11, 1, 1, 15, 20, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (12, 1, 1, 16, 24, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (13, 1, 1, 17, 25, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (14, 1, 1, 18, 21, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id, created_at, updated_at, deleted_at) VALUES (15, 1, 1, 19, 23, '2026-06-18 16:33:30.922895', '2026-06-18 16:33:30.922895', null);

-- 集中日志查询默认仅授予系统管理员
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description) VALUES (27, 1, 1, 'system:trace-log:query', '集中日志查询', 'audit', '按 traceId 查询网关和服务实例日志');
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, icon, sort, route_root) VALUES (27, 1, 1, 'trace-log-page', '集中日志查询', 'trace-log', 4, 'operation-log', 3, 'system');
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id) VALUES (16, 1, 1, 27, 27);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id) VALUES (27, 1, 1, 1, 27);

-- 接口调用图的进程调试权限，默认授予系统管理员。
INSERT INTO public.sys_permission (id, create_user, update_user, code, name, group_key, description) VALUES (28, 1, 1, 'system:call-graph:debug', '接口调用图', 'audit', '分析可信项目并调试接口调用');
INSERT INTO public.sys_menu_route (id, create_user, update_user, code, name, route_name, parent_id, icon, sort, route_root) VALUES (28, 1, 1, 'api-call-graph-page', '接口调用图', 'api-call-graph', 4, 'operation-log', 4, 'system');
INSERT INTO public.sys_menu_route_permission (id, create_user, update_user, menu_route_id, permission_id) VALUES (17, 1, 1, 28, 28);
INSERT INTO public.sys_role_permission (id, create_user, update_user, role_id, permission_id) VALUES (28, 1, 1, 1, 28);

-- 接口调用图探针。前面的初始字典使用显式 ID，此处起使用库生成的 ID。
SELECT setval(pg_get_serial_sequence('public.sys_dict_aggregate', 'id'), max(id)) FROM public.sys_dict_aggregate;
SELECT setval(pg_get_serial_sequence('public.sys_dict_item', 'id'), max(id)) FROM public.sys_dict_item;

INSERT INTO public.sys_dict_aggregate (namespace, aggregate_key, label, description)
VALUES ('system', 'api_call_graph_probe', '接口调用图探针', '控制每个请求的方法调用记录数及每次调用的快照值数量');

INSERT INTO public.sys_dict_item (namespace, aggregate_key, dict_key, value, label, description)
VALUES
  ('system', 'api_call_graph_probe', 'maxCallsPerRequest', '0', '每个请求最多记录的方法调用次数', '非负整数，0 表示不限制次数'),
  ('system', 'api_call_graph_probe', 'maxSnapshotValuesPerCall', '1000', '每次方法调用最多采集的快照值数量', '入参与出参共用此额度，非负整数，0 表示不限制值数量');

-- 个人创作。前面的菜单、角色关系使用显式 ID。
-- Initial seed data can use explicit IDs. Align identity sequences before inserting.

DO $$
DECLARE
  table_name text;
  identity_sequence regclass;
  max_id bigint;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'sys_permission', 'sys_menu_route', 'sys_menu_route_permission', 'sys_role_permission'
  ]
  LOOP
    identity_sequence := pg_get_serial_sequence('public.' || table_name, 'id');
    EXECUTE format('SELECT coalesce(max(id), 0) FROM public.%I', table_name) INTO max_id;
    IF pg_sequence_last_value(identity_sequence) IS NULL
      OR pg_sequence_last_value(identity_sequence) < max_id THEN
      PERFORM setval(identity_sequence, greatest(max_id, 1), max_id > 0);
    END IF;
  END LOOP;
END $$;

-- 首次启用时只建立空白主页，不导入原型素材或账号登录名。
INSERT INTO public.creation_profile (account_id, slug, nickname, bio)
SELECT id, 'sola', 'Sola', '' FROM public.sys_account
WHERE id = 1 AND is_enabled AND deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- 初次安装仅授予系统管理员，重跑脚本不会恢复已撤销的角色授权。
WITH installed AS (
    INSERT INTO public.sys_permission (code, name, group_key, description)
    VALUES
        ('creation:menu', '我的创作入口', 'creation', '在侧边栏显示我的创作'),
        ('creation:read', '查看自己的创作', 'creation', '读取个人主页、私密内容和草稿'),
        ('creation:write', '编辑自己的创作', 'creation', '编辑资料、上传素材、保存和删除个人内容'),
        ('creation:publish', '公开自己的创作', 'creation', '发布内容、更新公开版本或调整公开范围')
    ON CONFLICT (code) DO NOTHING
    RETURNING id
)
INSERT INTO public.sys_role_permission (role_id, permission_id)
SELECT admin.id, installed.id FROM public.sys_role AS admin CROSS JOIN installed
WHERE admin.code = 'system-admin' AND admin.deleted_at IS NULL
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.sys_menu_route (code, name, route_name, parent_id, icon, sort, hide_header, route_root)
VALUES ('creation-page', '我的创作', 'creation', null, 'creation', 5, true, 'system')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.sys_menu_route_permission (menu_route_id, permission_id)
SELECT menu.id, permission.id FROM public.sys_menu_route AS menu CROSS JOIN public.sys_permission AS permission
WHERE menu.code = 'creation-page' AND menu.deleted_at IS NULL
    AND permission.code = 'creation:menu' AND permission.deleted_at IS NULL
ON CONFLICT (menu_route_id, permission_id) DO NOTHING;
