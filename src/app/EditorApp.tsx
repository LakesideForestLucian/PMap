import { useState } from 'react';
import sampleProject from '../../线索获取与分配.pmap.json';
import viewerTemplate from '../../build/viewer/viewer.html?raw';
import { buildOfflineHtml, toHtmlFileName } from '../io/exportHtml';
import {
  downloadTextFile,
  isFileAccessSupported,
  isPickerCancel,
  openJsonFile,
  pickSaveTarget,
  writeTextFile,
  type JsonFileHandle,
} from '../io/fileAccess';
import { parseProjectJson, readMinimalProject } from '../io/minimalProject';

const EXPORT_NOTICE =
  'HTML 包含整个项目，包括未在卡面显示的字段、其他专题和备注。只读不等于脱敏。\n\n确定导出吗？';

interface Status {
  tone: 'ok' | 'error';
  text: string;
}

export function EditorApp() {
  const [project, setProject] = useState<unknown>(sampleProject);
  const [fileHandle, setFileHandle] = useState<JsonFileHandle | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const isFsSupported = isFileAccessSupported();
  const projectName = readMinimalProject(project).name;

  async function run(action: () => Promise<string>) {
    try {
      setStatus({ tone: 'ok', text: await action() });
    } catch (error) {
      if (isPickerCancel(error)) return;
      setStatus({ tone: 'error', text: error instanceof Error ? error.message : String(error) });
    }
  }

  const exportHtml = () =>
    run(async () => {
      if (!window.confirm(EXPORT_NOTICE)) return '已取消导出';
      const html = buildOfflineHtml(viewerTemplate, project);
      downloadTextFile(html, toHtmlFileName(projectName), 'text/html');
      return '已发起下载离线 HTML（保存位置由浏览器决定）';
    });

  const openFile = () =>
    run(async () => {
      const { handle, text } = await openJsonFile();
      const data = parseProjectJson(text, handle.name);
      readMinimalProject(data);
      setProject(data);
      setFileHandle(handle);
      return `已打开 ${handle.name}`;
    });

  const saveToOriginal = () =>
    run(async () => {
      if (!fileHandle) throw new Error('还没有打开文件，请先「打开」或「另存为」');
      await writeTextFile(fileHandle, `${JSON.stringify(project, null, 2)}\n`);
      return `已写回原文件 ${fileHandle.name}`;
    });

  const saveAs = () =>
    run(async () => {
      const handle = await pickSaveTarget(`${projectName}.pmap.json`);
      await writeTextFile(handle, `${JSON.stringify(project, null, 2)}\n`);
      setFileHandle(handle);
      return `已另存为 ${handle.name}`;
    });

  return (
    <main style={{ padding: 32, display: 'grid', gap: 16, maxWidth: 720 }}>
      <h1 style={{ fontSize: 20, margin: 0 }}>{projectName}</h1>
      <p style={{ margin: 0, color: '#5b6270' }}>
        当前文件：{fileHandle ? fileHandle.name : '内置样例（未关联本地文件）'}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={exportHtml}>导出离线 HTML</button>
        <button onClick={openFile} disabled={!isFsSupported}>打开…</button>
        <button onClick={saveToOriginal} disabled={!isFsSupported || !fileHandle}>写回原文件</button>
        <button onClick={saveAs} disabled={!isFsSupported}>另存为…</button>
      </div>
      {!isFsSupported && (
        <p style={{ margin: 0, color: '#b54708' }}>
          当前浏览器不支持直接读写本地文件，请用 Chrome 或 Edge 通过 localhost 打开编辑器。
        </p>
      )}
      {status && (
        <p role="status" style={{ margin: 0, color: status.tone === 'ok' ? '#067647' : '#b42318' }}>
          {status.text}
        </p>
      )}
    </main>
  );
}
