import { ProjectException } from '@nest-cloud/sdk';
import { resolve, relative, isAbsolute } from 'node:path';
import { CREATION_MEDIA } from '../../../constants/creation-media.constants';
import { MiddlewareConfigKeys } from '../../../config-keys';
import { MiddlewareConfigUtil } from '../../../utils/middleware-config.util';
import { DEFAULT_UPLOAD_ROOT_DIR } from '../file.constants';

export class CreationMediaUtil {
  static root() {
    const root = resolve(
      MiddlewareConfigUtil.getString(
        MiddlewareConfigKeys.CreationMediaRootDir,
        CREATION_MEDIA.root,
      ),
    );
    const uploads = MiddlewareConfigUtil.getString(
      MiddlewareConfigKeys.UploadRootDir,
      DEFAULT_UPLOAD_ROOT_DIR,
    );
    this.checkRoot(root, [
      resolve(uploads),
      resolve('public'),
      resolve(__dirname, '../../../../public'),
    ]);
    return root;
  }

  static checkRoot(root: string, publicRoots: string[]) {
    for (const dir of publicRoots) {
      const fromPublic = relative(dir, root);
      if (!isAbsolute(fromPublic) && !/^\.\.(?:[\\/]|$)/.test(fromPublic)) {
        throw new ProjectException('创作素材目录不能位于公开目录内', 500);
      }
    }
  }

  /** 图片、视频按文件头识别。HTML 始终作为不可直接执行的源文件传输。 */
  static detect(header: Buffer, name: string, size: number) {
    if (size <= 0) throw new ProjectException('文件不能为空', 400);
    if (/\.html?$/i.test(name)) {
      if (size > CREATION_MEDIA.htmlBytes || header.includes(0)) {
        throw new ProjectException('请使用 1 MB 以内的单文件 HTML', 400);
      }
      return 'text/plain';
    }
    const prefix = header.toString('hex');
    const ascii = header.toString('latin1');
    if (prefix.startsWith('ffd8ff')) return 'image/jpeg';
    if (prefix.startsWith('89504e470d0a1a0a')) return 'image/png';
    if (/^GIF8[79]a/.test(ascii)) return 'image/gif';
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp';
    if (
      ascii.slice(4, 8) === 'ftyp' &&
      /^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash|MSNV)/.test(ascii.slice(8))
    )
      return 'video/mp4';
    if (prefix.startsWith('1a45dfa3') && ascii.includes('webm')) return 'video/webm';
    throw new ProjectException('支持 JPG、PNG、GIF、WebP、MP4、WebM 和单文件 HTML', 400);
  }

  static type(mimeType: string) {
    return mimeType === 'text/plain' ? 'html' : mimeType.startsWith('image/') ? 'image' : 'video';
  }
}
