import { useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Spinner } from './components';
import { api, dateTime, number } from './lib';

type Page = { id: string; name: string };
type Post = {
  id: string;
  message: string;
  created_at: string | null;
  permalink: string | null;
  shares: number | null;
};

export default function MetaPages({ project }: { project: string }) {
  const [pages, setPages] = useState<Page[] | null>(null);
  const [page, setPage] = useState('');
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);
  const query = `?project=${encodeURIComponent(project)}`;

  async function loadPages() {
    const current = ++request.current;
    setLoading(true);
    setPages(null);
    setPage('');
    setPosts(null);
    setError('');
    try {
      const result = await api<{ pages: Page[] }>(`/meta/pages${query}`);
      if (current === request.current) setPages(result.pages);
    } catch (e) {
      if (current === request.current) setError((e as Error).message);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  async function loadPosts(id: string) {
    const current = ++request.current;
    setPage(id);
    setPosts(null);
    setError('');
    setLoading(Boolean(id));
    if (!id) return;
    try {
      const result = await api<{ posts: Post[] }>(`/meta/pages/${id}/posts${query}`);
      if (current === request.current) setPosts(result.posts);
    } catch (e) {
      if (current === request.current) setError((e as Error).message);
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  return (
    <section className="panel meta-connection" aria-labelledby="meta-pages-title">
      <div className="panel-heading">
        <div>
          <h2 id="meta-pages-title">Páginas do Facebook</h2>
          <p>
            Consulte publicações e compartilhamentos da Página antes de escolher conteúdo para
            divulgar.
          </p>
        </div>
      </div>
      <div className="oauth-connect-actions">
        <button className="button secondary" onClick={() => void loadPages()} disabled={loading}>
          Carregar Páginas
        </button>
        {Boolean(pages?.length) && (
          <select
            aria-label="Selecionar Página do Facebook"
            value={page}
            onChange={(event) => void loadPosts(event.target.value)}
          >
            <option value="">Selecione uma Página</option>
            {pages?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        )}
        {loading && (
          <span role="status">
            <Spinner /> Carregando dados da Página
          </span>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {(error || pages?.length === 0) && (
        <p className="muted">
          Se sua Página não aparecer, reconecte com o Facebook e autorize a leitura das Páginas que
          você administra.
        </p>
      )}
      {posts?.length === 0 && <p className="muted">Nenhuma publicação disponível</p>}
      {Boolean(posts?.length) && (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Publicação da Página</th>
                <th>Publicada em</th>
                <th>Compartilhamentos</th>
              </tr>
            </thead>
            <tbody>
              {posts?.map((post) => (
                <tr key={post.id}>
                  <td>
                    <p>{post.message || 'Publicação sem texto'}</p>
                    {post.permalink && (
                      <a href={post.permalink} target="_blank" rel="noreferrer">
                        Ver no Facebook <ArrowUpRight size={14} />
                      </a>
                    )}
                  </td>
                  <td>{post.created_at ? dateTime(post.created_at) : '—'}</td>
                  <td>{post.shares === null ? '—' : number(post.shares)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
