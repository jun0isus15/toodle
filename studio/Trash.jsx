import { useEffect, useState } from 'react';
import { api } from './api.js';

/** 내린 글 목록. 되살리면 초고로 돌아오고, 바로 공개되지는 않는다. (온라인 admin 전용) */
export default function Trash({ onRestored }) {
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState(null);

  const load = () => api('/api/trash').then((r) => (r.error ? setError(r.error) : setPosts(r.posts)));
  useEffect(() => {
    load();
  }, []);

  const restore = async (p) => {
    setError(null);
    const r = await api('/api/restore', { id: p.id });
    if (r.ok) onRestored(r.slug);
    else setError(r.error);
  };

  return (
    <section className="trash">
      <h2>휴지통</h2>
      {error && <pre className="status err">{error}</pre>}
      {posts?.length === 0 && <p className="muted">내린 글이 없습니다.</p>}
      {posts?.map((p) => (
        <div key={p.id} className="trash-item">
          <div>
            <strong>{p.title ?? p.slug}</strong>
            <small>{p.deletedAt.slice(0, 10)} 에 내림</small>
          </div>
          <button type="button" className="danger" onClick={() => restore(p)}>
            초고로 되살리기
          </button>
        </div>
      ))}
    </section>
  );
}
