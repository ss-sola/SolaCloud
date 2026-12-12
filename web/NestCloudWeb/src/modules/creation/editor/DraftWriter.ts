import { CreationApi } from '../api/CreationApi';
import type { CreationDocument, Entry, Saved, Visibility } from '../types';
import { CreationUtil } from '../utils/CreationUtil';

interface DraftApi {
  save: typeof CreationApi.save;
  release: typeof CreationApi.release;
}

/** 自动保存、手动保存和发布共用一个顺序队列。每次写入都接续上次服务器返回的版本。 */
export class DraftWriter {
  private identity: Saved | { version: number };
  private persisted: string;
  private tail: Promise<unknown> = Promise.resolve();
  private finished = false;
  private readonly api: DraftApi;

  constructor(initial: CreationDocument, entry?: Entry, api: DraftApi = CreationApi) {
    this.identity = entry ? { id: entry.id, version: entry.version! } : { version: 0 };
    this.persisted = JSON.stringify(initial);
    this.api = api;
  }

  dirty(doc: CreationDocument) {
    return !this.finished && JSON.stringify(doc) !== this.persisted;
  }

  save(doc: CreationDocument) {
    return this.queue(async () => {
      if (!this.dirty(doc)) return;
      const message = CreationUtil.validate(doc, false);
      if (message) throw new Error(message);
      this.identity = await this.api.save({ ...this.identity, document: doc });
      this.persisted = JSON.stringify(doc);
    });
  }

  release(doc: CreationDocument, visibility: Visibility) {
    return this.queue(async () => {
      if (this.finished) return;
      const message = CreationUtil.validate(doc, true);
      if (message) throw new Error(message);
      this.identity = await this.api.release({ ...this.identity, document: doc }, visibility);
      this.persisted = JSON.stringify(doc);
      this.finished = true;
    });
  }

  private queue(action: () => Promise<void>) {
    const request = this.tail.then(action);
    this.tail = request.catch(() => undefined);
    return request;
  }
}
