import { createRoot } from 'react-dom/client';
import { EditorApp } from './app/EditorApp';
import './styles/base.css';

const root = document.getElementById('root');
if (!root) throw new Error('编辑器页面缺少 #root 容器');
createRoot(root).render(<EditorApp />);
