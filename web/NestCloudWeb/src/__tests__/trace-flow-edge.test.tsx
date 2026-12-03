import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TraceFlowEdge, TraceMethodEdge } from '../modules/system/components/TraceFlowEdge';
import {
  buildTraceCallTree,
  layoutTraceCallTree,
} from '../modules/system/utils/traceLogPresentation';

const response = { status: 304, method: 'GET', path: '/api/system/permissions' };
const service = {
  entryId: 'cached-response',
  timestampNs: '1000000001',
  service: 'system-service',
  instance: 'system-3201',
  instanceAddress: '127.0.0.1:3201',
  level: 'INFO',
  message: '[time] INFO [SystemRequestLog] ' + JSON.stringify(response),
};
const cachedEdge = layoutTraceCallTree(
  buildTraceCallTree([
    {
      ...service,
      entryId: 'ingress',
      timestampNs: '1000000000',
      service: 'gateway-service',
      instance: 'gateway-3100',
      instanceAddress: '127.0.0.1:3100',
      message:
        '[time] INFO [GatewayProxyService] ' +
        JSON.stringify({
          ...response,
          service: service.service,
          instance: service.instance,
        }),
    },
    service,
  ]),
).edges[0];

function mountEdge(edge = cachedEdge) {
  const { container } = render(
    <svg>
      <TraceFlowEdge edge={edge} />
    </svg>,
  );
  const rail = container.querySelector('path[id]')!;
  const particles = () => [...container.querySelectorAll('[data-trace-flow]')];
  function expectStaticGeometry() {
    expect(rail).toBeInTheDocument();
    expect(rail).toHaveAttribute('d', edge.path);
    expect(container.querySelector('polygon')).not.toBeInTheDocument();
    for (const { x, y } of [edge.from, edge.to]) {
      expect(container.querySelector(`circle[cx="${x}"][cy="${y}"]`)).toBeInTheDocument();
    }
  }
  return { particles, rail, expectStaticGeometry };
}

describe('trace flow edge', () => {
  let media: EventTarget & { matches: boolean };

  beforeEach(() => {
    media = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => media);
    vi.stubGlobal('IntersectionObserver', undefined);
  });

  it.each([
    [34, 1],
    [200, 2],
    [500, 3],
  ])(
    'renders the appropriate number of native motion paths for a %ipx horizontal span',
    (dx, count) => {
      expect(cachedEdge.failed).toBe(false);
      expect(Math.abs(cachedEdge.to.x - cachedEdge.from.x)).toBe(34);
      expect(cachedEdge.to.y - cachedEdge.from.y).toBe(100);
      const { from } = cachedEdge;
      const to = { x: from.x + dx, y: from.y + 100 };
      const path = `M ${from.x} ${from.y} C ${from.x} ${from.y + 50}, ${to.x} ${to.y - 50}, ${to.x} ${to.y}`;
      const scene = mountEdge(dx === 34 ? cachedEdge : { ...cachedEdge, to, path });
      expect(scene.particles()).toHaveLength(count);
      for (const particle of scene.particles()) {
        const pathReference = particle.querySelector('animateMotion mpath');
        expect(pathReference).toBeInTheDocument();
        expect(
          pathReference!.getAttribute('href') ?? pathReference!.getAttribute('xlink:href'),
        ).toBe('#' + scene.rail.id);
      }
      scene.expectStaticGeometry();
    },
  );

  it('responds to changes in the reduced motion preference', () => {
    media.matches = true;
    const scene = mountEdge();
    expect(scene.particles()).toHaveLength(0);
    scene.expectStaticGeometry();
    for (const reduced of [false, true]) {
      act(() => {
        media.matches = reduced;
        media.dispatchEvent(Object.assign(new Event('change'), { matches: reduced }));
      });
      expect(scene.particles()).toHaveLength(reduced ? 0 : 1);
      scene.expectStaticGeometry();
    }
  });

  it('keeps the same arrowless rails and endpoint dots for cross-service links', () => {
    const scene = mountEdge({ ...cachedEdge, kind: 'between' });
    scene.expectStaticGeometry();
  });

  it('animates a playback link only while its recorded call is running', () => {
    const { container, rerender } = render(
      <svg>
        <TraceFlowEdge edge={cachedEdge} playbackState="pending" />
      </svg>,
    );
    const link = container.querySelector('[data-playback-state]')!;
    const pulse = () => link.querySelector('path[pathLength="100"]');
    expect(link).toHaveAttribute('data-playback-state', 'pending');
    expect(pulse()).not.toBeInTheDocument();
    expect(link.querySelector('[data-trace-flow]')).not.toBeInTheDocument();

    rerender(
      <svg>
        <TraceFlowEdge edge={cachedEdge} playbackState="running" />
      </svg>,
    );
    expect(pulse()).toHaveAttribute('d', cachedEdge.path);
    expect(link.querySelector('[data-trace-flow]')).not.toBeInTheDocument();
    rerender(
      <svg>
        <TraceFlowEdge edge={cachedEdge} playbackState="running" playbackPaused />
      </svg>,
    );
    expect(link).toHaveAttribute('data-playback-paused', 'true');

    act(() => {
      media.matches = true;
      media.dispatchEvent(new Event('change'));
    });
    expect(pulse()).not.toBeInTheDocument();
    act(() => {
      media.matches = false;
      media.dispatchEvent(new Event('change'));
    });
    rerender(
      <svg>
        <TraceFlowEdge edge={cachedEdge} playbackState="succeeded" />
      </svg>,
    );
    expect(link).toHaveAttribute('data-playback-state', 'succeeded');
    expect(pulse()).not.toBeInTheDocument();
    expect(link.querySelector('[data-trace-flow]')).not.toBeInTheDocument();
  });

  it('reuses the arrowless flow effect for method links while keeping them interactive', () => {
    const edge = { ...cachedEdge, kind: 'inside' as const };
    const onPoint = vi.fn();
    const onToggle = vi.fn();
    const { container } = render(
      <svg>
        <TraceMethodEdge
          edge={edge}
          label="#1 → #2"
          active={false}
          pressed={false}
          adjacent={false}
          onPoint={onPoint}
          onToggle={onToggle}
        />
      </svg>,
    );
    const link = screen.getByRole('button', { name: '方法连线 #1 → #2' });
    const path = container.querySelector('path[id]')!;
    expect(path).toHaveAttribute('d', edge.path);
    const pulse = link.querySelector('animateMotion mpath')!;
    expect(pulse.getAttribute('href') ?? pulse.getAttribute('xlink:href')).toBe('#' + path.id);
    expect(link.querySelector('polygon')).not.toBeInTheDocument();
    expect(link.querySelector(`circle[cx="${edge.to.x}"][cy="${edge.to.y}"]`)).toBeInTheDocument();
    fireEvent.focus(link);
    expect(onPoint).toHaveBeenLastCalledWith(edge.id);
    fireEvent.keyDown(link, { key: 'Enter' });
    expect(onToggle).toHaveBeenCalledWith(edge.id, edge.parentId);
    fireEvent.blur(link);
    expect(onPoint).toHaveBeenLastCalledWith();
    act(() => {
      media.matches = true;
      media.dispatchEvent(new Event('change'));
    });
    expect(link.querySelector('[data-trace-flow]')).not.toBeInTheDocument();
    expect(path).toBeInTheDocument();
  });

  it('removes offscreen motion and resumes when the edge returns', () => {
    let setVisible: (visible: boolean) => void;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(
          private notify: (entries: { target: Element; isIntersecting: boolean }[]) => void,
        ) {}
        observe(target: Element) {
          setVisible = (isIntersecting) => this.notify([{ target, isIntersecting }]);
        }
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
    const scene = mountEdge();
    for (const visible of [true, false, true]) {
      act(() => setVisible(visible));
      expect(scene.particles()).toHaveLength(visible ? 1 : 0);
      scene.expectStaticGeometry();
    }
  });
});
