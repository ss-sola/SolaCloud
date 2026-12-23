import { Injectable } from '@nestjs/common';
import {
  GATEWAY_CUSTOM_ROUTES,
  GATEWAY_ROUTE_GROUPS,
  type GatewayRoute,
} from '../../constants/gateway-routes.constants';

const RUNTIME_DICTIONARY_PATH = '/api/system/dictionaries/runtime';
const RUNTIME_DICTIONARY_QUERY_KEYS = new Set(['namespace', 'aggregateKey', 'keys']);

@Injectable()
export class GatewayRouteService {
  getPath(target: string): string | undefined {
    const path = target.split('?', 1)[0];
    return /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+$/.test(path) ? path : undefined;
  }

  find(method: string, path: string, query: string): GatewayRoute | undefined {
    const verb = method === 'HEAD' ? 'GET' : method;
    if (path === RUNTIME_DICTIONARY_PATH) {
      const params = new URLSearchParams(query);
      const namespaces = params.getAll('namespace');
      if (
        namespaces.length !== 1 ||
        namespaces[0] !== 'common' ||
        [...params.keys()].some((key) => !RUNTIME_DICTIONARY_QUERY_KEYS.has(key))
      )
        return undefined;
    }
    for (const entry of GATEWAY_CUSTOM_ROUTES) {
      if (
        entry.method === verb &&
        (entry.pattern ? entry.pattern.test(path) : entry.path === path)
      ) {
        return entry.route;
      }
    }
    const group = GATEWAY_ROUTE_GROUPS.find(({ prefix }) => path.startsWith(prefix));
    if (group?.routes[verb]?.includes(path.slice(group.prefix.length))) {
      return { upstream: group.upstream };
    }
    return undefined;
  }
}
