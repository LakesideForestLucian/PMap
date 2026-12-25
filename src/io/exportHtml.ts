export const PROJECT_PLACEHOLDER = '<script type="application/json" id="pmap-project"></script>';

/**
 * 把项目数据填进播放器模板，得到可离线打开的单文件 HTML。
 * `<` 转义成 \u003c，防止数据里的 `</script>` 或 `<!--` 提前结束脚本标签；JSON.parse 会原样还原。
 */
export function buildOfflineHtml(template: string, project: unknown): string {
  const first = template.indexOf(PROJECT_PLACEHOLDER);
  const last = template.lastIndexOf(PROJECT_PLACEHOLDER);
  if (first === -1 || first !== last) {
    const found = first === -1 ? 0 : '多于 1';
    throw new Error(`播放器模板里应当恰好有 1 个项目数据占位标签，实际找到 ${found} 个`);
  }
  const json = JSON.stringify(project).replace(/</g, '\\u003c');
  const filled = `<script type="application/json" id="pmap-project">${json}</script>`;
  return template.slice(0, first) + filled + template.slice(first + PROJECT_PLACEHOLDER.length);
}

/** 文件名里去掉各系统不允许的字符。 */
export function toHtmlFileName(projectName: string): string {
  const safe = projectName.replace(/[\\/:*?"<>|]/g, '_').trim();
  return `${safe || 'pmap'}.html`;
}
