import { lazy, Suspense, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../../../app/state/authStore';
import { useToastStore } from '../../../shared/state/toastStore';
import { CreationApi } from '../api/CreationApi';
import type { Entry, Works } from '../types';
import { CreationUtil } from '../utils/CreationUtil';
import { Brand, Failure, Icon, Share } from '../components/Common';
import { Feed } from '../components/Feed';
import { Reading } from '../components/Reading';
import { ActionsDialog, ProfileDialog } from '../components/OwnerDialogs';
import '../styles/creation.css';

const Editor = lazy(() => import('../editor/Editor'));

export default function CreationPage() {
  const accountId = useAuthStore((s) => s.account?.accountId);
  const queryClient = useQueryClient();
  const toast = useToastStore((s) => s.addToast);
  const [profileEdit, setProfileEdit] = useState(false);
  const [menu, setMenu] = useState<{ entry: Entry; draft: boolean }>();
  const [editor, setEditor] = useState<{ id?: string }>();
  const [detail, setDetail] = useState<{ entry: Entry; works: Works }>();
  const top = useRef<HTMLDivElement>(null);
  const lastScroll = useRef(0);
  const profileKey = ['creation', 'profile', accountId];
  const profile = useQuery({
    queryKey: profileKey,
    queryFn: CreationApi.open,
    enabled: Boolean(accountId),
    retry: false,
    gcTime: 0,
  });
  const refresh = (message?: string) => {
    setMenu(undefined);
    if (message) toast('success', message);
    void queryClient.invalidateQueries({ queryKey: ['creation', 'mine', accountId] });
    void queryClient.invalidateQueries({ queryKey: ['creation', 'picker', accountId] });
  };
  const move = (back: boolean) => {
    const viewport = top.current?.parentElement;
    if (!viewport) return;
    if (!back) lastScroll.current = viewport.scrollTop;
    requestAnimationFrame(() => {
      viewport.scrollTop = back ? lastScroll.current : 0;
    });
  };
  const write = (entry?: Entry) => {
    if (!detail) move(false);
    setDetail(undefined);
    setMenu(undefined);
    setEditor({ id: entry?.id });
  };
  if (profile.isPending)
    return (
      <div className="cr cr-pending" role="status">
        正在打开创作主页…
      </div>
    );
  if (profile.isError)
    return (
      <div className="cr">
        <Failure error={profile.error} retry={() => void profile.refetch()} />
      </div>
    );
  const { profile: author, canWrite, canPublish } = profile.data;
  return (
    <div className="cr cr-owner" ref={top}>
      <div hidden={!!editor || !!detail}>
        <Feed
          owner={{
            accountId: accountId!,
            profile: author,
            write: canWrite ? write : undefined,
            profileEdit: canWrite ? () => setProfileEdit(true) : undefined,
            actions: canWrite ? (entry, draft) => setMenu({ entry, draft }) : undefined,
            read: (entry, works) => {
              move(false);
              setDetail({ entry, works });
            },
          }}
        />
      </div>
      {profileEdit && (
        <ProfileDialog
          profile={author}
          close={() => setProfileEdit(false)}
          done={(result) => {
            queryClient.setQueryData(profileKey, { ...profile.data, profile: result });
            setProfileEdit(false);
            toast('success', '主页资料已更新');
          }}
        />
      )}
      {menu && (
        <ActionsDialog
          {...menu}
          canPublish={canPublish}
          close={() => setMenu(undefined)}
          edit={() => write(menu.entry)}
          done={refresh}
        />
      )}
      {detail && (
        <>
          <header className="cr-toolbar">
            <Brand />
            <div className="cr-row">
              {detail.entry.isPublic && <Share path={CreationUtil.link(detail.entry.id)} />}
              {canWrite && (
                <button className="cr-primary" onClick={() => write(detail.entry)}>
                  <Icon name="edit" />
                  编辑
                </button>
              )}
            </div>
          </header>
          <div className="cr-content cr-detail">
            <button
              className="cr-subtle"
              onClick={() => {
                setDetail(undefined);
                move(true);
              }}
            >
              <Icon name="left" />
              返回主页
            </button>
            <Reading {...detail} profile={author} guest={false} />
          </div>
        </>
      )}
      {editor && (
        <Suspense fallback={<div className="cr-pending">正在打开编辑器…</div>}>
          <Editor
            id={editor.id}
            profile={author}
            accountId={accountId!}
            canPublish={canPublish}
            close={(message) => {
              setEditor(undefined);
              move(true);
              refresh(message);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
