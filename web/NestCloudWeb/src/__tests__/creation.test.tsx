import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { RouteRegistry } from '../app/routes/routeRegistry';
import { CreationApi } from '../modules/creation/api/CreationApi';
import { HtmlStage, WeightLab } from '../modules/creation/components/Interactive';
import { Prose } from '../modules/creation/components/Prose';
import Editor from '../modules/creation/editor/Editor';
import { DraftWriter } from '../modules/creation/editor/DraftWriter';
import { CreationUtil } from '../modules/creation/utils/CreationUtil';
import type { CreationDocument, DraftRequest, Visibility } from '../modules/creation/types';

const profile = { nickname: 'Sola', slug: 'sola', bio: '山间日记' };
const doc: CreationDocument = {
  kind: 'article',
  title: '山间时钟',
  tags: ['日常'],
  blocks: [{ type: 'text', text: '光标之前，光标之后。' }],
};
const item = { id: 'published', document: doc, publishedAt: '2026-12-12T09:00:00Z' };

function mount(view: React.ReactNode, path = '/') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>{view}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('个人创作入口与访客阅读', () => {
  it('只有一个受管理菜单驱动的入口', () => {
    expect(RouteRegistry.resolvePath({ routeName: 'creation' } as never)).toBe('/system/creation');
    expect(RouteRegistry.getPageConfig('creation')?.title).toBe('我的创作');
  });
  it.each(['/u/sola', '/p/published'])('匿名访问 %s 只发出公开请求', async (path) => {
    const fetch = vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({
        code: 200,
        data: { item, list: [item], profile, works: {}, pageNum: 1, pageSize: 10, total: 1 },
      }),
    }));
    vi.stubGlobal('fetch', fetch);
    const previousTitle = document.title;
    const view = mount(<App />, path);
    expect(await screen.findByText('山间时钟')).toBeVisible();
    expect(screen.queryByText('草稿箱')).not.toBeInTheDocument();
    expect(screen.queryByText('写点什么')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '管理模块切换' })).not.toBeInTheDocument();
    expect(fetch.mock.calls.length).toBeGreaterThan(0);
    for (const [url] of fetch.mock.calls) expect(url).toContain('/api/creation/public/');
    expect(document.title).toBe((path.startsWith('/u/') ? 'Sola' : doc.title) + ' · SolaCloud');
    view.unmount();
    expect(document.title).toBe(previousTitle);
  });
  it('正文只解释约定的 Markdown，外部脚本和危险链接不会成为节点', () => {
    const { container } = render(
      <Prose
        text={
          '## 标题\n<script>alert(1)</script>\n[危险](javascript:alert(1))\n[安全](https://example.com)'
        }
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelectorAll('a')).toHaveLength(1);
    expect(screen.getByRole('heading')).toHaveTextContent('标题');
    expect(screen.getByRole('link')).toHaveAttribute('rel', 'noopener noreferrer nofollow');
  });
  it('HTML 作品需要主动运行，隔离脚本且可停止', async () => {
    const get = vi.spyOn(CreationApi, 'source').mockResolvedValue('<h1>互动</h1>');
    const { container } = render(<HtmlStage mediaKey="id" title="演示" guest />);
    expect(get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('运行作品'));
    const frame = await screen.findByTitle('演示');
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(frame.getAttribute('srcdoc')).toContain("connect-src 'none'");
    expect(frame.getAttribute('srcdoc')).toContain("form-action 'none'");
    fireEvent.click(screen.getByText('停止运行'));
    expect(container.querySelector('iframe')).toBeNull();
  });
  it('权重为 5 与 5% 是不同的分配，所有节点关闭时不能模拟', () => {
    render(<WeightLab />);
    expect(screen.getByText(/5 ÷ 195 = 2.56%/)).toBeVisible();
    fireEvent.click(screen.getByText('试试新节点 5%'));
    expect(screen.getByText(/10 ÷ 200 = 5.00%/)).toBeVisible();
    fireEvent.click(screen.getByText(/模拟 1,000 次请求/));
    const counts = screen.getAllByText(/^[ABC] \d+ 次$/);
    expect(counts).toHaveLength(3);
    expect(counts.reduce((sum, node) => sum + Number(node.textContent?.split(' ')[1]), 0)).toBe(
      1000,
    );
    for (const range of screen.getAllByRole('slider'))
      fireEvent.change(range, { target: { value: '0' } });
    expect(screen.getByText(/模拟 1,000 次请求/)).toBeDisabled();
    expect(screen.queryByText('本次结果')).not.toBeInTheDocument();
  });
});

describe('编辑与草稿', () => {
  it('从空白随记切入文章只有一个段落，点击上传后仍按失焦前的光标分割段落', async () => {
    const user = userEvent.setup();
    vi.spyOn(CreationApi, 'upload').mockResolvedValue({ type: 'image', mediaKey: 'asset' });
    const save = vi.spyOn(CreationApi, 'save').mockResolvedValue({ id: 'draft', version: 1 });
    const close = vi.fn();
    const { container } = mount(
      <Editor accountId={1} profile={profile} canPublish close={close} />,
    );
    await user.click(screen.getByText('文章'));
    expect(container.querySelectorAll('.cr-paragraph')).toHaveLength(1);
    const area = screen.getByLabelText('正文段落 1') as HTMLTextAreaElement;
    fireEvent.change(area, { target: { value: '光标之前，光标之后。' } });
    area.focus();
    area.setSelectionRange(5, 5);
    await user.click(screen.getByText('图片'));
    const file = screen.getByLabelText('选择上传文件');
    fireEvent.change(file, {
      target: { files: [new File(['jpeg'], 'image.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(() => expect(container.querySelectorAll('.cr-paragraph')).toHaveLength(2));
    expect(screen.getByLabelText('正文段落 1')).toHaveValue('光标之前，');
    expect(screen.getByLabelText('正文段落 3')).toHaveValue('光标之后。');
    await user.click(screen.getByRole('button', { name: '保存草稿并关闭' }));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    const draft = save.mock.calls.at(-1)?.[0];
    expect(draft?.document.blocks.map((b) => b.type)).toEqual(['text', 'image', 'text']);
  });

  it('在段落中连续添加图片、视频与作品不会打乱后文', () => {
    const blocks = CreationUtil.insert(
      doc.blocks,
      [
        { type: 'image', mediaKey: 'i' },
        { type: 'video', mediaKey: 'v' },
        { type: 'work', workId: 'w' },
      ],
      { index: 0, offset: 5 },
    );
    expect(blocks.map((b) => b.type)).toEqual(['text', 'image', 'video', 'work', 'text']);
    expect(blocks.at(-1)).toEqual({ type: 'text', text: '光标之后。' });
    expect(CreationUtil.move(blocks, 2, -1)[1].type).toBe('video');
  });

  it('连点保存、发布遵循同一版本链，发布后不会再写入草稿', async () => {
    const calls: string[] = [];
    const save = vi.fn(async (input: DraftRequest) => {
      calls.push('save-' + input.version);
      return { id: 'abc', version: input.version + 1 };
    });
    const release = vi.fn(async (input: DraftRequest, scope: Visibility) => {
      calls.push(scope + '-' + input.version);
      return { id: 'abc', version: input.version + 1 };
    });
    const writer = new DraftWriter(CreationUtil.newDocument('article'), undefined, {
      save,
      release,
    });
    const newer = { ...doc, title: '新题目' };
    await Promise.all([
      writer.save(doc),
      writer.save(doc),
      writer.save(newer),
      writer.release(newer, 'public'),
      writer.save(doc),
    ]);
    expect(calls).toEqual(['save-0', 'save-1', 'public-2']);
    expect(release).toHaveBeenCalledWith({ id: 'abc', version: 2, document: newer }, 'public');
    expect(writer.dirty(newer)).toBe(false);
  });
  it('保存失败保留原文和版本，重试成功后再清除未保存状态', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('网络中断'))
      .mockResolvedValueOnce({ id: item.id, version: 4 });
    const writer = new DraftWriter(doc, { ...item, version: 3 }, { save, release: vi.fn() });
    const newer = { ...doc, title: '再试一次' };
    await expect(writer.save(newer)).rejects.toThrow('网络中断');
    expect(writer.dirty(newer)).toBe(true);
    await writer.save(newer);
    expect(save).toHaveBeenLastCalledWith({ id: item.id, version: 3, document: newer });
    expect(writer.dirty(newer)).toBe(false);
  });
  it('默认仅自己保存，切换到公开后必须再次确认才发布', async () => {
    const user = userEvent.setup();
    const release = vi
      .spyOn(CreationApi, 'release')
      .mockResolvedValue({ id: 'created', version: 1 });
    vi.spyOn(CreationApi, 'save').mockResolvedValue({ id: 'draft', version: 1 });
    const close = vi.fn();
    mount(<Editor accountId={1} profile={profile} canPublish close={close} />);
    expect(screen.getByRole('switch')).not.toBeChecked();
    await user.type(screen.getByLabelText('随记正文'), '我的第一条随记');
    await user.click(screen.getByRole('switch'));
    await user.click(screen.getByText('公开发布'));
    expect(release).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole('dialog')).getByText('确认发布'));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(release).toHaveBeenCalledWith(
      expect.objectContaining({ document: expect.objectContaining({ kind: 'note' }) }),
      'public',
    );
  });
});
