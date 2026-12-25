import { createRoot } from 'react-dom/client';
import { ViewerApp, type ViewerLoad } from './app/ViewerApp';
import { parseProjectJson, readMinimalProject } from './io/minimalProject';
import './styles/base.css';

function loadEmbeddedProject(): ViewerLoad {
  const text = document.getElementById('pmap-project')?.textContent?.trim() ?? '';
  if (!text) {
    return { error: '文件里没有项目数据。请在编辑器里用「导出离线 HTML」生成。' };
  }
  try {
    return { project: readMinimalProject(parseProjectJson(text, '离线 HTML')) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('播放器页面缺少 #root 容器');
createRoot(root).render(<ViewerApp load={loadEmbeddedProject()} />);
