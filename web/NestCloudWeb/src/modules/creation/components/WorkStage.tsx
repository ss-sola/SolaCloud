import { useState } from 'react';
import { CreationApi } from '../api/CreationApi';
import { formats, type CreationDocument, type MediaBlock } from '../types';
import { CreationUtil } from '../utils/CreationUtil';
import { Icon, SafeLink, Scene } from './Common';
import { Album, Film, Picture } from './Media';
import { Clock, HtmlStage, WeightLab } from './Interactive';

function Compare({ images, guest }: { images: MediaBlock[]; guest: boolean }) {
  const [amount, setAmount] = useState(50);
  return (
    <div>
      <div className="cr-compare">
        <Picture block={images[1]} guest={guest} alt="对比后" />
        <div style={{ clipPath: `inset(0 ${100 - amount}% 0 0)` }}>
          <Picture block={images[0]} guest={guest} alt="对比前" />
        </div>
        <span style={{ left: amount + '%' }}>
          <b>↔</b>
        </span>
        <input
          aria-label="拖动对比两张图片"
          type="range"
          min="0"
          max="100"
          value={amount}
          onChange={(event) => setAmount(Number(event.target.value))}
        />
      </div>
      <p className="cr-caption">
        {images[0].caption || images[1].caption
          ? [images[0].caption || '左图', images[1].caption || '右图'].join('　/　')
          : '左右拖动，查看两张图片的变化'}
      </p>
    </div>
  );
}

interface Props {
  doc: CreationDocument;
  guest: boolean;
}
export function WorkStage({ doc, guest }: Props) {
  const media = doc.blocks.filter(CreationUtil.isMedia);
  const first = media[0];
  if (doc.format === 'clock') return <Clock />;
  if (doc.format === 'weights') return <WeightLab />;
  if (doc.format === 'link' && CreationUtil.safeLink(doc.href))
    return (
      <div className="cr-project">
        <Icon name="link" size={28} />
        <p>{doc.href}</p>
        <SafeLink href={doc.href}>
          打开项目 <Icon name="arrow" />
        </SafeLink>
      </div>
    );
  if (doc.format === 'gallery' && first) return <Album images={media} guest={guest} />;
  if (doc.format === 'compare' && media.length === 2)
    return <Compare images={media} guest={guest} />;
  if (doc.format === 'video' && first?.type === 'video')
    return (
      <figure>
        <Film block={first} guest={guest} />
        {first.caption && <figcaption className="cr-caption">{first.caption}</figcaption>}
      </figure>
    );
  if (doc.format === 'html' && first?.type === 'html')
    return (
      <HtmlStage key={first.mediaKey} mediaKey={first.mediaKey} guest={guest} title={doc.title} />
    );
  return <div className="cr-broken">请补全作品内容后再预览。</div>;
}

export function WorkCover({ doc, guest }: Props) {
  const media = doc.blocks.filter(CreationUtil.isMedia);
  const first = media[0];
  const kind = doc.format ?? 'gallery';
  const label = kind === 'clock' || kind === 'weights' ? '互动演示' : formats[kind];
  return (
    <div className={'cr-cover cr-cover-' + kind}>
      {kind === 'clock' ? (
        <Scene minutes={1060} />
      ) : first?.type === 'image' ? (
        <Picture block={first} guest={guest} alt={doc.title} />
      ) : first?.type === 'video' ? (
        <video
          preload="metadata"
          playsInline
          muted
          crossOrigin={guest ? 'anonymous' : 'use-credentials'}
          src={CreationApi.media(first.mediaKey, guest) + '#t=0.1'}
        />
      ) : kind === 'weights' ? (
        <svg
          className="cr-network"
          viewBox="0 0 300 136"
          fill="none"
          role="img"
          aria-label="三个服务节点"
        >
          <path
            d="m64 84 86-48 86 48-86 43z"
            stroke="#559c84"
            strokeDasharray="4 4"
            strokeWidth="2"
          />
          {[
            [64, 80],
            [150, 37],
            [236, 80],
          ].map(([x, y], i) => (
            <g
              key={x}
              transform={`translate(${x} ${y})`}
              stroke={i === 1 ? '#a86928' : '#25765d'}
              strokeLinejoin="round"
              strokeWidth="1.4"
            >
              <path
                d="M-24 -10 0 -23 24 -10v29L0 32l-24-13z"
                fill={i === 1 ? '#e6a150' : '#59ae91'}
              />
              <path d="M-24 -10 0 -23 24 -10 0 3z" fill={i === 1 ? '#ffe4b1' : '#b8edd4'} />
              <path d="M0 3v29M24-10 0 3l-24-13m0 15L0 18l24-13" />
              <path d="m-17 1 8 4m-8 10 8 4" stroke="white" strokeWidth="2" />
            </g>
          ))}
        </svg>
      ) : (
        <Icon name={kind === 'gallery' ? 'image' : kind} size={48} />
      )}
      <span className="cr-counter">
        <Icon size={14} name={kind === 'gallery' ? 'image' : kind} />
        {kind === 'gallery' ? media.length + ' 张' : label}
      </span>
    </div>
  );
}
