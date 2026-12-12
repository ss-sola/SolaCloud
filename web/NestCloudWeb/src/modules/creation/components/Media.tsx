import { useRef, useState } from 'react';
import type { MediaBlock } from '../types';
import { CreationApi } from '../api/CreationApi';
import { Dialog, Icon } from './Common';

interface MediaProps {
  block: MediaBlock;
  guest: boolean;
}
interface AlbumProps {
  images: MediaBlock[];
  guest: boolean;
}

export function Picture({ block, guest, alt }: MediaProps & { alt?: string }) {
  const [failed, setFailed] = useState('');
  const src = CreationApi.media(block.mediaKey, guest);
  if (failed === src) return <span className="cr-broken">图片暂不可用</span>;
  return (
    <img
      src={src}
      alt={block.caption || alt || '照片'}
      loading="lazy"
      crossOrigin={guest ? 'anonymous' : 'use-credentials'}
      onError={() => setFailed(src)}
    />
  );
}

export function Film({ block, guest }: MediaProps) {
  const [failed, setFailed] = useState('');
  const src = CreationApi.media(block.mediaKey, guest);
  return failed === src ? (
    <p className="cr-broken">视频暂不可用，请检查格式或访问权限。</p>
  ) : (
    <video
      key={src}
      aria-label={block.caption || '视频'}
      crossOrigin={guest ? 'anonymous' : 'use-credentials'}
      className="cr-film"
      src={src}
      onError={() => setFailed(src)}
      controls
      preload="metadata"
      playsInline
    />
  );
}

export function Album({
  images,
  guest,
  initial = 0,
  zoom = false,
}: AlbumProps & { initial?: number; zoom?: boolean }) {
  const [index, setIndex] = useState(initial);
  const [big, setBig] = useState(false);
  const start = useRef<number | null>(null);
  const count = images.length;
  const at = index % count;
  const change = (step: number) => setIndex((n) => (n + count + step) % count);
  if (!count) return null;
  const current = images[at];
  return (
    <div
      className="cr-album"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') change(-1);
        if (e.key === 'ArrowRight') change(1);
      }}
    >
      <div
        className={'cr-slide' + (zoom ? ' cr-zoom' : '')}
        onTouchStart={(event) => {
          start.current = event.touches[0].clientX;
        }}
        onTouchEnd={(event) => {
          if (start.current == null) return;
          const dx = event.changedTouches[0].clientX - start.current;
          if (Math.abs(dx) > 45) change(dx > 0 ? -1 : 1);
          start.current = null;
        }}
      >
        <Picture block={current} guest={guest} alt={`第 ${at + 1} 张照片`} />
        {count > 1 && (
          <>
            <span className="cr-counter">
              {at + 1} / {count}
            </span>
            <button className="cr-over cr-prev" aria-label="上一张" onClick={() => change(-1)}>
              <Icon name="prev" />
            </button>
            <button className="cr-over cr-next" aria-label="下一张" onClick={() => change(1)}>
              <Icon name="next" />
            </button>
          </>
        )}
        {!zoom && (
          <button className="cr-over cr-max" aria-label="放大查看" onClick={() => setBig(true)}>
            <Icon name="expand" />
          </button>
        )}
      </div>
      {current.caption && (
        <p className="cr-caption" aria-live="polite">
          {current.caption}
        </p>
      )}
      {count > 1 && (
        <div className="cr-thumbs">
          {images.map((block, i) => (
            <button
              aria-label={`第 ${i + 1} 张`}
              aria-pressed={i === at}
              key={i}
              onClick={() => setIndex(i)}
            >
              <Picture block={block} guest={guest} />
            </button>
          ))}
        </div>
      )}
      {big && (
        <Dialog title="查看照片" wide close={() => setBig(false)}>
          <Album images={images} guest={guest} zoom initial={at} />
        </Dialog>
      )}
    </div>
  );
}

export function Grid({ images, guest, inline = false }: AlbumProps & { inline?: boolean }) {
  const [zoom, setZoom] = useState<number | null>(null);
  if (!images.length) return null;
  return (
    <>
      <div
        className={`cr-grid cr-grid-${Math.min(images.length, 3)} ${inline ? 'cr-inline-photo' : ''}`}
      >
        {images.slice(0, 9).map((block, i) => (
          <button
            type="button"
            key={block.mediaKey + i}
            aria-label={`查看第 ${i + 1} 张图片`}
            onClick={() => setZoom(i)}
          >
            <Picture block={block} guest={guest} />
            {i === 8 && images.length > 9 && <span>+{images.length - 9}</span>}
          </button>
        ))}
      </div>
      {zoom !== null && (
        <Dialog title="查看照片" wide close={() => setZoom(null)}>
          <Album images={images} guest={guest} initial={zoom} zoom />
        </Dialog>
      )}
    </>
  );
}
