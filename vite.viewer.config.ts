import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 播放器模板构建：单入口、单文件，所有脚本和样式内联，不依赖 public 目录。
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: 'build/viewer',
    emptyOutDir: true,
    rollupOptions: { input: 'viewer.html' },
  },
});
