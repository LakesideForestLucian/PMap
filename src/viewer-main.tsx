import { createRoot } from 'react-dom/client';
import { ViewerApp, type ViewerLoad } from './app/ViewerApp';
import { validate } from './model/validate';
import './styles/base.css';
import './styles/card.css';
import './styles/viewer.css';

function toLoad(text: string, source: string): ViewerLoad {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { errors: [{ code: 'shape', message: `无法解析${source}里的项目 JSON：${reason}` }] };
  }
  const { project, errors, warnings } = validate(data);
  return project ? { project, warnings } : { errors };
}

async function loadProject(): Promise<ViewerLoad> {
  const text = document.getElementById('pmap-project')?.textContent?.trim() ?? '';
  if (text) return toLoad(text, '离线 HTML ');
  // 开发模式下没有嵌入数据时加载样例，方便调试；生产构建会删掉这个分支，样例不会打进模板。
  if (import.meta.env.DEV) {
    const sample = await import('../线索获取与分配.pmap.json');
    return toLoad(JSON.stringify(sample.default), '样例');
  }
  return { errors: [{ code: 'shape', message: '文件里没有项目数据。请在编辑器里用「导出离线 HTML」生成。' }] };
}

const root = document.getElementById('root');
if (!root) throw new Error('播放器页面缺少 #root 容器');
const reactRoot = createRoot(root);
void loadProject().then((load) => reactRoot.render(<ViewerApp load={load} />));
