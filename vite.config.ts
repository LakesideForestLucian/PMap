/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 编辑器构建。播放器模板由 vite.viewer.config.ts 先行产出，编辑器以文本方式引入。
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    rollupOptions: { input: 'editor.html' },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
