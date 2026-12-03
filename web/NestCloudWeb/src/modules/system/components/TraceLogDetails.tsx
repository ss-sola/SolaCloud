import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { TraceLogApi, type TraceDateRange } from '../api/traceLogApi';
import { parseLog } from '../utils/traceLogPresentation';
import styles from './TraceLogDetails.module.css';

interface TraceLogDetailProps {
  traceId: string;
  entryId: string;
  range?: TraceDateRange;
}

export function TraceLogDetails({ traceId, entryId, range }: TraceLogDetailProps) {
  const [open, setOpen] = useState(false);

  return (
    <details
      open={open}
      className={styles.details}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span className={styles.expand}>查看详情</span>
        <span className={styles.collapse}>收起详情</span>
      </summary>
      {open ? <TraceLogContent traceId={traceId} entryId={entryId} range={range} /> : null}
    </details>
  );
}

export function TraceLogContent({ traceId, entryId, range }: TraceLogDetailProps) {
  const [rawOpen, setRawOpen] = useState(false);
  const detail = useQuery({
    queryKey: ['trace-log-detail', traceId, entryId, range],
    queryFn: ({ signal }) => TraceLogApi.detail(traceId, entryId, { signal, range }),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  if (detail.isPending) {
    return (
      <p className={styles.feedback} role="status">
        正在加载详情…
      </p>
    );
  }
  if (detail.isError) {
    return (
      <div className={styles.feedback}>
        <span className="text-danger" role="alert">
          {detail.error.message}
        </span>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={() => void detail.refetch()}
        >
          重试
        </button>
      </div>
    );
  }
  const message = detail.data.message;
  const parsed = parseLog(message);
  const { fields, methodName } = parsed;
  if (!methodName && !fields?.httpDetails) {
    return <LogCode>{formatRawMessage(message, parsed)}</LogCode>;
  }
  return (
    <div className={styles.content}>
      <div className={styles.payloadGrid}>
        {methodName ? (
          <>
            <PayloadField label="入参" section={fields?.methodDetails?.input} />
            <PayloadField label="出参" section={fields?.methodDetails?.output} />
          </>
        ) : (
          <>
            <HttpPayload
              label="请求"
              fields={requestSections}
              sections={fields?.httpDetails}
              hideEmpty
            />
            <HttpPayload label="响应" fields={responseSections} sections={fields?.httpDetails} />
          </>
        )}
      </div>
      <details
        className={`${styles.details} ${styles.raw}`}
        onToggle={(event) => setRawOpen(event.currentTarget.open)}
      >
        <summary>日志原文</summary>
        {rawOpen && <LogCode>{formatRawMessage(message, parsed)}</LogCode>}
      </details>
    </div>
  );
}

function formatRawMessage(
  message: string,
  { content, context, fields }: ReturnType<typeof parseLog>,
) {
  if (!fields) return message;
  return message.replace(content, () => (context ? '\n' : '') + JSON.stringify(fields, null, 2));
}

type Sections = NonNullable<NonNullable<ReturnType<typeof parseLog>['fields']>['httpDetails']>;

function hasRequestContent({ state, value }: Sections[string]) {
  if (state === 'empty') return false;
  if (state !== 'captured') return true;
  if (value == null) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return typeof value !== 'object' || Object.keys(value).length > 0;
}

function HttpPayload({
  label,
  fields,
  sections,
  hideEmpty = false,
}: {
  label: string;
  fields: Readonly<Record<string, string>>;
  sections?: Sections;
  hideEmpty?: boolean;
}) {
  const headingId = useId();
  const capturedFields = Object.entries(fields).filter(([key]) => {
    const section = sections?.[key];
    return section && (!hideEmpty || hasRequestContent(section));
  });
  if (hideEmpty && !capturedFields.length) return null;
  return (
    <section className={styles.panel} aria-labelledby={headingId}>
      <h4 id={headingId} className={styles.panelHeading}>
        {label}
      </h4>
      {capturedFields.length ? (
        <div className={styles.httpFields}>
          {capturedFields.map(([key, name]) =>
            key === 'requestHeaders' || key === 'responseHeaders' ? (
              <details key={key} className={`${styles.details} ${styles.httpHeaders}`}>
                <summary>
                  {name}
                  {sections?.[key]?.state === 'truncated' && (
                    <span className={styles.captureState} data-state="truncated">
                      已截断
                    </span>
                  )}
                </summary>
                <PayloadValue section={sections?.[key]} />
              </details>
            ) : (
              <PayloadField key={key} label={name} section={sections?.[key]} nested />
            ),
          )}
        </div>
      ) : (
        <p className={styles.empty}>内容未采集</p>
      )}
    </section>
  );
}

function PayloadField({
  label,
  section,
  nested,
}: {
  label: string;
  section?: Sections[string];
  nested?: boolean;
}) {
  const headingId = useId();
  const Heading = nested ? 'h5' : 'h4';
  const state = section?.state ?? 'omitted';
  const value = section?.value;
  return (
    <section className={nested ? styles.field : styles.panel} aria-labelledby={headingId}>
      <div className={nested ? styles.fieldHeading : styles.panelHeading}>
        <Heading id={headingId}>{label}</Heading>
        {state !== 'captured' && value !== undefined && (
          <span className={styles.captureState} data-state={state}>
            {stateLabels[state]}
          </span>
        )}
      </div>
      <PayloadValue section={section} />
    </section>
  );
}

function PayloadValue({ section }: { section?: Sections[string] }) {
  if (section?.value === undefined) {
    return <p className={styles.empty}>{stateLabels[section?.state ?? 'omitted'] || '暂无内容'}</p>;
  }
  return <LogCode>{JSON.stringify(section.value, null, 2)}</LogCode>;
}

function LogCode({ children }: { children: string }) {
  return (
    <pre className={styles.code}>
      <code>{children}</code>
    </pre>
  );
}

const requestSections = {
  params: '路径参数',
  query: '查询参数',
  requestBody: '请求正文',
  requestHeaders: '请求头',
};

const responseSections = {
  responseBody: '响应内容',
  responseHeaders: '响应头',
};

const stateLabels = {
  captured: '',
  truncated: '已截断',
  omitted: '内容未采集',
  empty: '无正文',
  skipped: '按规则跳过正文',
};
