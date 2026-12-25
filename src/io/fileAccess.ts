// File System Access API 在 TypeScript 的 DOM 类型里还没有，这里只声明用到的部分。
export interface JsonFileHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

interface PickerOptions {
  types?: { description: string; accept: Record<string, string[]> }[];
  suggestedName?: string;
}

type PickerWindow = Window & {
  showOpenFilePicker?: (options?: PickerOptions) => Promise<JsonFileHandle[]>;
  showSaveFilePicker?: (options?: PickerOptions) => Promise<JsonFileHandle>;
};

const JSON_TYPES = [{ description: 'PMap 项目', accept: { 'application/json': ['.json'] } }];

export function isFileAccessSupported(): boolean {
  const picker = window as PickerWindow;
  return typeof picker.showOpenFilePicker === 'function' && typeof picker.showSaveFilePicker === 'function';
}

/** 用户在选择框里点了取消。 */
export function isPickerCancel(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

export async function openJsonFile(): Promise<{ handle: JsonFileHandle; text: string }> {
  const picker = window as PickerWindow;
  if (!picker.showOpenFilePicker) throw new Error('当前浏览器不支持直接打开本地文件');
  const [handle] = await picker.showOpenFilePicker({ types: JSON_TYPES });
  const text = await (await handle.getFile()).text();
  return { handle, text };
}

export async function pickSaveTarget(suggestedName: string): Promise<JsonFileHandle> {
  const picker = window as PickerWindow;
  if (!picker.showSaveFilePicker) throw new Error('当前浏览器不支持另存为本地文件');
  return picker.showSaveFilePicker({ types: JSON_TYPES, suggestedName });
}

export async function writeTextFile(handle: JsonFileHandle, text: string): Promise<void> {
  try {
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`写入文件 ${handle.name} 失败：${reason}`);
  }
}

/** 触发浏览器下载。浏览器不告知最终保存位置，调用方只能提示「已发起下载」。 */
export function downloadTextFile(text: string, fileName: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
