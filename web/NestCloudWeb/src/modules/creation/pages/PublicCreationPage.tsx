import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { CreationApi } from '../api/CreationApi';
import { Brand, Failure, Icon, Share, usePublicTitle } from '../components/Common';
import { Feed } from '../components/Feed';
import { Reading } from '../components/Reading';
import { CreationUtil } from '../utils/CreationUtil';
import '../styles/creation.css';

function PublicItem({ id }: { id: string }) {
  const item = useQuery({
    queryKey: ['creation', 'public-item', id],
    queryFn: () => CreationApi.publicItem(id),
    retry: false,
    gcTime: 0,
  });
  const data = item.data;
  usePublicTitle(data?.item.document.title || data?.profile?.nickname);
  return (
    <>
      <header className="cr-toolbar">
        {data?.profile ? (
          <Link to={CreationUtil.home(data.profile.slug)}>
            <Brand />
          </Link>
        ) : (
          <Brand />
        )}
        {data && <Share path={CreationUtil.link(id)} />}
      </header>
      <div className="cr-content cr-detail">
        {item.isPending && (
          <div role="status" className="cr-pending">
            正在加载…
          </div>
        )}
        {item.isError ? (
          <Failure error={item.error} guest retry={() => void item.refetch()} />
        ) : (
          data?.profile && (
            <>
              <Link to={CreationUtil.home(data.profile.slug)} className="cr-subtle">
                <Icon name="left" />
                {data.profile.nickname} 的主页
              </Link>
              <Reading entry={data.item} profile={data.profile} works={data.works} guest />
            </>
          )
        )}
      </div>
    </>
  );
}

export default function PublicCreationPage() {
  const { slug, id } = useParams();
  useEffect(() => {
    if (window.scrollY) window.scrollTo(0, 0);
  }, [slug, id]);
  return (
    <main className="cr cr-public">
      {id ? <PublicItem key={id} id={id} /> : slug && <Feed key={slug} slug={slug} />}
    </main>
  );
}
