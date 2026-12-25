import type { MinimalProject } from '../io/minimalProject';

export type ViewerLoad = { project: MinimalProject } | { error: string };

export function ViewerApp({ load }: { load: ViewerLoad }) {
  if ('error' in load) {
    return (
      <main style={{ padding: 32, color: '#b42318' }}>
        <h1 style={{ fontSize: 18 }}>无法打开这个文件</h1>
        <p>{load.error}</p>
      </main>
    );
  }
  const { name, firstCard } = load.project;
  return (
    <main style={{ padding: 32 }}>
      <h1 style={{ fontSize: 20, margin: '0 0 24px' }}>{name}</h1>
      {firstCard ? (
        <article
          data-testid="card"
          style={{
            width: 240,
            borderRadius: 8,
            overflow: 'hidden',
            background: '#fff',
            boxShadow: '0 1px 4px rgba(15, 23, 42, 0.18)',
          }}
        >
          <div style={{ background: firstCard.color, color: '#fff', padding: '6px 12px', fontSize: 12 }}>
            {firstCard.typeName}
          </div>
          <div style={{ padding: '12px', fontSize: 15, fontWeight: 600 }}>{firstCard.title}</div>
        </article>
      ) : (
        <p>这张图还没有卡片。</p>
      )}
    </main>
  );
}
