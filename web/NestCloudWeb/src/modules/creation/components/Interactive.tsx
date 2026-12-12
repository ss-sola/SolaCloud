import { useEffect, useState } from 'react';
import { CreationApi } from '../api/CreationApi';
import { Dialog, Icon, Scene } from './Common';

const dayScenes: [string, number][] = [
  ['清晨', 390],
  ['正午', 720],
  ['黄昏', 1060],
  ['深夜', 1350],
];
const dayMinutes = 1440;

export function Clock() {
  const [minutes, setMinutes] = useState(1060);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setMinutes((value) => (value + 4) % dayMinutes), 80);
    return () => window.clearInterval(timer);
  }, [playing]);
  const select = (value: number) => {
    setPlaying(false);
    setMinutes(value);
  };
  const time = [Math.floor(minutes / 60), minutes % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
  return (
    <div className="cr-clock">
      <div className="cr-clock-view">
        <Scene minutes={minutes} />
        <time>{time}</time>
        <div className="cr-player cr-row">
          <button
            className="cr-glass"
            aria-label={playing ? '暂停时间' : '播放一天'}
            onClick={() => setPlaying(!playing)}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input
            type="range"
            min={0}
            max={dayMinutes - 1}
            value={minutes}
            aria-label="山色时间"
            aria-valuetext={time}
            onChange={(e) => select(Number(e.target.value))}
          />
          <button className="cr-glass" aria-label="重置时间" onClick={() => select(1060)}>
            <Icon name="repeat" />
          </button>
        </div>
      </div>
      <div className="cr-row cr-times">
        {dayScenes.map(([label, value]) => (
          <button key={value} aria-pressed={value === minutes} onClick={() => select(value)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

const nodes = [
  { id: 'A', name: '旧节点 A' },
  { id: 'B', name: '旧节点 B' },
  { id: 'C', name: '新节点 C' },
];
const initialWeights = [95, 95, 5];
const samples = 1000;

export function WeightLab() {
  const [values, setValues] = useState(initialWeights);
  const [result, setResult] = useState<number[]>();
  const total = values.reduce((sum, n) => sum + n, 0);
  const pct = values.map((n) => (total ? (n / total) * 100 : 0));
  const update = (next: number[]) => {
    setValues(next);
    setResult(undefined);
  };
  const run = () => {
    const counts = [0, 0, 0];
    for (let i = 0; i < samples; i++) {
      const value = Math.random() * total;
      const index = value < values[0] ? 0 : value < values[0] + values[1] ? 1 : 2;
      counts[index]++;
    }
    setResult(counts);
  };
  return (
    <div className="cr-lab">
      <div className="cr-row cr-between">
        <strong>预计流量分布</strong>
        <button className="cr-subtle" onClick={() => update(initialWeights)}>
          <Icon name="repeat" />
          重置
        </button>
      </div>
      <p className="cr-hint">
        {total
          ? `新节点占比 ${values[2]} ÷ ${total} = ${pct[2].toFixed(2)}%`
          : '没有可用节点，请调高一个权重。'}
      </p>
      <div className="cr-meter">
        {pct.map((n, i) => (
          <span key={i} style={{ width: n + '%' }} />
        ))}
      </div>
      {nodes.map(({ name }, i) => (
        <label key={name} className="cr-node">
          <span>
            <b>{name}</b>
            <output>{values[i]}</output>
            <strong>{pct[i].toFixed(2)}%</strong>
          </span>
          <input
            type="range"
            aria-label={name + ' 权重'}
            min="0"
            max="100"
            value={values[i]}
            onChange={(event) =>
              update(values.map((v, k) => (k === i ? Number(event.target.value) : v)))
            }
          />
        </label>
      ))}
      <div className="cr-row cr-wrap">
        <button className="cr-primary" disabled={!total} onClick={run}>
          <Icon name="play" />
          模拟 1,000 次请求
        </button>
        <button className="cr-secondary" onClick={() => update([95, 95, 10])}>
          试试新节点 5%
        </button>
      </div>
      {result && (
        <p role="status" className="cr-results">
          <span>本次结果</span>
          <strong>新节点占比 {result[2] / 10}%</strong>
          <span className="cr-counts">
            {result.map((count, i) => (
              <span key={nodes[i].id}>
                {nodes[i].id} {count} 次
              </span>
            ))}
          </span>
        </p>
      )}
      <details>
        <summary>查看计算方法</summary>
        <p>
          每次在总权重范围内随机取一个值，按各节点的权重区间分配请求。权重为 0
          的节点不会收到请求。模拟仅在当前页面运行。
        </p>
      </details>
    </div>
  );
}

/** 源码由用户主动加载。独立不透明源，不提供表单、弹窗、同源或顶部导航能力。 */
export const sandboxPolicy = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'"><meta name="referrer" content="no-referrer">`;

export function HtmlStage({
  mediaKey,
  guest,
  title,
}: {
  mediaKey: string;
  guest: boolean;
  title: string;
}) {
  const [source, setSource] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [expanded, setExpanded] = useState(false);
  const start = async () => {
    setState('loading');
    try {
      const html = await CreationApi.source(mediaKey, guest);
      if (!html.trim()) throw new Error('页面内容为空');
      setSource('<!doctype html>' + sandboxPolicy + html);
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  if (!source)
    return (
      <div className="cr-start">
        <Icon name="html" size={32} />
        <h3>{title || '交互页面'}</h3>
        <p>
          {state === 'failed'
            ? '页面暂不可用，请稍后重试。'
            : '此作品包含作者编写的脚本，将在隔离窗口中运行。'}
        </p>
        <button className="cr-primary" disabled={state === 'loading'} onClick={start}>
          <Icon name="play" />
          {state === 'loading' ? '正在加载…' : '运行作品'}
        </button>
      </div>
    );
  const frame = (
    <iframe
      referrerPolicy="no-referrer"
      sandbox="allow-scripts"
      srcDoc={source}
      title={title || '交互作品'}
    />
  );
  return (
    <div className="cr-html">
      {expanded ? (
        <Dialog title={title} wide close={() => setExpanded(false)}>
          {frame}
        </Dialog>
      ) : (
        frame
      )}
      <div className="cr-row cr-end">
        <button className="cr-subtle" onClick={() => setExpanded(true)}>
          <Icon name="expand" />
          放大体验
        </button>
        <button className="cr-subtle" onClick={() => setSource('')}>
          <Icon name="close" />
          停止运行
        </button>
      </div>
    </div>
  );
}
