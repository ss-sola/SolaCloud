import { Fragment, type ReactNode } from 'react';
import { SafeLink } from './Common';

/** 只处理排版语法。外部图片、脚本、任意 HTML 都不会变成文档节点。 */
function Inline({ text }: { text: string }) {
  const tokens = text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g);
  return (
    <>
      {tokens.map((token, index) => {
        if (index % 2 === 0) return token;
        if (token.startsWith('**')) return <strong key={index}>{token.slice(2, -2)}</strong>;
        if (token.startsWith('`')) return <code key={index}>{token.slice(1, -1)}</code>;
        const split = token.indexOf('](');
        return (
          <SafeLink key={index} href={token.slice(split + 2, -1)}>
            {token.slice(1, split)}
          </SafeLink>
        );
      })}
    </>
  );
}

export function Prose({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i++];
    const key = i;
    if (!line.trim()) continue;
    if (line.startsWith('```')) {
      const code: string[] = [];
      while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++]);
      i++;
      parts.push(
        <pre key={key}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
    } else if (/^#{1,3} /.test(line)) {
      const Heading = line.startsWith('###') ? 'h3' : 'h2';
      parts.push(
        <Heading key={key}>
          <Inline text={line.replace(/^#+\s/, '')} />
        </Heading>,
      );
    } else if (/^> ?/.test(line)) {
      parts.push(
        <blockquote key={key}>
          <Inline text={line.replace(/^>\s?/, '')} />
        </blockquote>,
      );
    } else if (/^([-*]|\d+\.) /.test(line)) {
      const List = /^\d/.test(line) ? 'ol' : 'ul';
      const prefix = List === 'ol' ? /^\d+\. / : /^[-*] /;
      const items = [line];
      while (i < lines.length && prefix.test(lines[i])) items.push(lines[i++]);
      parts.push(
        <List key={key}>
          {items.map((s, j) => (
            <li key={j}>
              <Inline text={s.replace(prefix, '')} />
            </li>
          ))}
        </List>,
      );
    } else {
      const paragraph = [line];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(?:#{1,3} |>|```|[-*] |\d+\. )/.test(lines[i])
      )
        paragraph.push(lines[i++]);
      parts.push(
        <p key={key}>
          {paragraph.map((s, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              <Inline text={s} />
            </Fragment>
          ))}
        </p>,
      );
    }
  }
  return <div className="cr-prose">{parts}</div>;
}
