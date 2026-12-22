-- 在 SolaCloud 业务库按需执行。先备份相关菜单、授权关系和字典，再进行清理。
-- 仅处理旧版本的两个页面、专用权限和内置探针参数，保留登录日志及操作日志。
BEGIN;

DO $$
DECLARE
  menu_ids integer[];
  permission_ids integer[];
BEGIN
  SELECT ARRAY(
    SELECT id FROM public.sys_menu_route
    WHERE (code, route_name) IN (('trace-log-page', 'trace-log'), ('api-call-graph-page', 'api-call-graph'))
  ) INTO menu_ids;

  SELECT ARRAY(
    SELECT id FROM public.sys_permission
    WHERE code IN ('system:trace-log:query', 'system:call-graph:debug')
  ) INTO permission_ids;

  -- 自定义菜单若复用了这些权限，删除最后一条关系会导致它变成无权限门槛的菜单。
  IF EXISTS (
    SELECT 1 FROM public.sys_menu_route_permission AS link
    JOIN public.sys_menu_route AS menu ON menu.id = link.menu_route_id
    WHERE link.deleted_at IS NULL AND menu.deleted_at IS NULL
      AND link.permission_id = ANY(permission_ids)
      AND NOT (link.menu_route_id = ANY(menu_ids))
  ) OR EXISTS (
    SELECT 1 FROM public.sys_menu_route
    WHERE parent_id = ANY(menu_ids) AND deleted_at IS NULL
      AND NOT (id = ANY(menu_ids))
  ) THEN
    RAISE EXCEPTION '请先迁移自定义菜单的父级或权限绑定，再执行可观测性清理';
  END IF;

  UPDATE public.sys_menu_route_permission
  SET deleted_at = now(), updated_at = now()
  WHERE menu_route_id = ANY(menu_ids) AND deleted_at IS NULL;

  UPDATE public.sys_role_permission
  SET deleted_at = now(), updated_at = now()
  WHERE permission_id = ANY(permission_ids) AND deleted_at IS NULL;

  UPDATE public.sys_menu_route
  SET is_enabled = false, deleted_at = now(), updated_at = now()
  WHERE id = ANY(menu_ids) AND deleted_at IS NULL;

  UPDATE public.sys_permission
  SET is_enabled = false, deleted_at = now(), updated_at = now()
  WHERE id = ANY(permission_ids) AND deleted_at IS NULL;

  UPDATE public.sys_dict_item
  SET is_enabled = false, deleted_at = now(), updated_at = now()
  WHERE namespace = 'system' AND aggregate_key = 'api_call_graph_probe'
    AND dict_key IN ('maxCallsPerRequest', 'maxSnapshotValuesPerCall')
    AND deleted_at IS NULL;

  -- 仍有自定义项时保留聚合及其管理入口。
  UPDATE public.sys_dict_aggregate AS aggregate
  SET is_enabled = false, deleted_at = now(), updated_at = now()
  WHERE aggregate.namespace = 'system' AND aggregate.aggregate_key = 'api_call_graph_probe'
    AND aggregate.deleted_at IS NULL AND NOT EXISTS (
      SELECT 1 FROM public.sys_dict_item AS item
      WHERE item.namespace = aggregate.namespace AND item.aggregate_key = aggregate.aggregate_key
        AND item.deleted_at IS NULL
    );
END $$;

COMMIT;
