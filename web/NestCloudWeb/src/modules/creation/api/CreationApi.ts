import { ApiClient } from '../../../shared/api/apiClient';
import {
  limits,
  type AssetKind,
  type AuthorProfile,
  type DraftRequest,
  type Feed,
  type Filter,
  type ItemResult,
  type Profile,
  type Saved,
  type Visibility,
} from '../types';

const base = '/api/creation';
const files = '/api/file/creation';

export class CreationApi {
  static open() {
    return ApiClient.post<AuthorProfile>(base + '/open');
  }

  static profile(profile: Profile) {
    return ApiClient.put<Profile>(base + '/profile', profile);
  }

  static feed(pageNum: number, filter: Filter, slug?: string) {
    const query = { ...filter, pageNum, pageSize: limits.pageSize };
    if (!slug) return ApiClient.get<Feed>(base + '/list', query);
    const { kind, tag, keyword, pageSize } = query;
    return ApiClient.get<Feed>(base + '/public/feed', {
      slug,
      pageNum,
      pageSize,
      kind,
      tag,
      keyword,
    });
  }

  static edit(id: string) {
    return ApiClient.get<ItemResult>(base + '/edit', { id });
  }

  static publicItem(id: string) {
    return ApiClient.get<ItemResult>(base + '/public/item', { id });
  }

  static save(input: DraftRequest) {
    return ApiClient.post<Saved>(base + '/draft', input);
  }

  static release(input: DraftRequest, visibility: Visibility) {
    return ApiClient.post<Saved>(base + '/release', { ...input, visibility });
  }

  static visibility(entry: Saved, visibility: Visibility) {
    return ApiClient.put<boolean>(base + '/visibility', {
      id: entry.id,
      version: entry.version,
      visibility,
    });
  }

  static remove({ id, version }: Saved, draftOnly: boolean) {
    return ApiClient.delete<boolean>(base + (draftOnly ? '/draft' : '/item'), { id, version });
  }

  static async upload(file: File, expected: AssetKind) {
    if (file.size > (expected === 'html' ? limits.htmlBytes : limits.bytes)) {
      throw new Error(
        expected === 'html' ? '请选择 1 MB 以内的单文件 HTML' : '每个文件最多 100 MB',
      );
    }
    const data = new FormData();
    data.append('file', file);
    const result = await ApiClient.request<{ mediaKey: string; type: AssetKind }>(
      files + '/upload',
      {
        method: 'POST',
        body: data,
      },
    );
    if (result.type !== expected) throw new Error('所选文件类型与展示方式不符');
    return { type: result.type, mediaKey: result.mediaKey };
  }

  static media(mediaKey: string, guest: boolean) {
    return ApiClient.buildUrl(files + (guest ? '/public' : '/preview'), { mediaKey });
  }

  static async source(mediaKey: string, guest: boolean) {
    const response = await fetch(this.media(mediaKey, guest), {
      credentials: guest ? 'omit' : 'include',
      cache: 'no-store',
    });
    if (!response.ok || !response.headers.get('Content-Type')?.startsWith('text/plain')) {
      throw new Error('作品暂时无法加载');
    }
    return response.text();
  }
}
