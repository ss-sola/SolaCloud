import {
  formats,
  kinds,
  type CreationDocument,
  type Entry,
  type Profile,
  type Works,
} from '../types';
import { CreationUtil } from '../utils/CreationUtil';
import { Icon } from './Common';
import { Film, Grid } from './Media';
import { Prose } from './Prose';
import { WorkStage } from './WorkStage';

export function Tags({ tags, onTag }: { tags: string[]; onTag?: (tag: string) => void }) {
  if (!tags.length) return null;
  return (
    <div className="cr-tags">
      {tags.map((tag) =>
        onTag ? (
          <button type="button" key={tag} onClick={() => onTag(tag)}>
            # {tag}
          </button>
        ) : (
          <span key={tag}># {tag}</span>
        ),
      )}
    </div>
  );
}

export function Meta({
  entry,
  draft = false,
  guest = false,
}: {
  entry: Entry;
  draft?: boolean;
  guest?: boolean;
}) {
  const doc = entry.document;
  return (
    <div className="cr-meta">
      <Icon name={doc.kind} size={15} />
      <span>{doc.format ? formats[doc.format] : kinds[doc.kind]}</span>
      <span>·</span>
      <time>{CreationUtil.date(draft ? entry.updatedAt : entry.publishedAt) || '预览'}</time>
      {doc.kind === 'article' && (
        <span className="cr-minutes">
          ·　{Math.max(1, Math.ceil(CreationUtil.text(doc).length / 400))} 分钟阅读
        </span>
      )}
      {!guest && !entry.isPublic && (
        <span className="cr-private">
          <Icon name="lock" size={13} />
          仅自己
        </span>
      )}
      {!draft && !guest && entry.hasDraft && <span className="cr-draft-flag">有草稿</span>}
    </div>
  );
}

export function Reading({
  entry,
  profile,
  works,
  guest,
  onTag,
}: {
  entry: Entry;
  profile: Profile;
  works: Works;
  guest: boolean;
  onTag?: (tag: string) => void;
}) {
  const doc = entry.document;
  const text = CreationUtil.text(doc);
  return (
    <article className="cr-reading">
      {doc.title && <h1>{doc.title}</h1>}
      <div className="cr-reading-byline">
        <span>{profile.nickname}</span>
        <Meta entry={entry} guest={guest} />
      </div>
      {doc.kind === 'work' ? (
        <>
          <WorkStage key={entry.id} doc={doc} guest={guest} />
          {text && (
            <section className="cr-work-note">
              <h2>创作手记</h2>
              <Prose text={text} />
            </section>
          )}
        </>
      ) : doc.kind === 'note' ? (
        <>
          <p className="cr-note-text">{text}</p>
          <Grid images={doc.blocks.filter(CreationUtil.isMedia)} guest={guest} />
        </>
      ) : (
        <Article doc={doc} works={works} guest={guest} />
      )}
      <Tags tags={doc.tags} onTag={onTag} />
    </article>
  );
}

function Article({ doc, works, guest }: { doc: CreationDocument; works: Works; guest: boolean }) {
  return (
    <div className="cr-article">
      {doc.blocks.map((block, i) => {
        if (block.type === 'text')
          return block.text.trim() ? <Prose key={i} text={block.text} /> : null;
        if (block.type === 'unavailable' || (block.type === 'work' && !works[block.workId])) {
          return (
            <p key={i} className="cr-unavailable">
              这件作品暂未公开或已移除。
            </p>
          );
        }
        if (block.type === 'work') {
          const work = works[block.workId];
          return (
            <figure className="cr-embedded" key={block.workId + i}>
              <div className="cr-row cr-between">
                <strong>
                  <Icon name="work" /> {work.title}
                </strong>
                {guest && (
                  <a
                    href={CreationUtil.link(block.workId)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    查看作品 <Icon name="arrow" size={15} />
                  </a>
                )}
              </div>
              <WorkStage doc={work} guest={guest} />
              {block.caption && <figcaption className="cr-caption">{block.caption}</figcaption>}
            </figure>
          );
        }
        return (
          <figure key={block.mediaKey + i}>
            {block.type === 'image' ? (
              <Grid images={[block]} guest={guest} inline />
            ) : block.type === 'video' ? (
              <Film block={block} guest={guest} />
            ) : null}
            {block.caption && <figcaption className="cr-caption">{block.caption}</figcaption>}
          </figure>
        );
      })}
    </div>
  );
}
