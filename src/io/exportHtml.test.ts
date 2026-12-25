import { describe, expect, it } from 'vitest';
import { buildOfflineHtml, PROJECT_PLACEHOLDER, toHtmlFileName } from './exportHtml';

const TEMPLATE = `<html><body>${PROJECT_PLACEHOLDER}<script>app()</script></body></html>`;

function extractJson(html: string): string {
  const match = html.match(/<script type="application\/json" id="pmap-project">([\s\S]*?)<\/script>/);
  if (!match) throw new Error('导出结果里找不到项目数据标签');
  return match[1];
}

describe('buildOfflineHtml', () => {
  it('填入的数据可以原样解析回来', () => {
    const project = { name: '测试', list: [1, 2], note: 'a & b' };
    expect(JSON.parse(extractJson(buildOfflineHtml(TEMPLATE, project)))).toEqual(project);
  });

  it('数据里的 </script> 和 <!-- 不会提前结束标签', () => {
    const project = { name: '</script><script>alert(1)</script><!--' };
    const html = buildOfflineHtml(TEMPLATE, project);
    const json = extractJson(html);
    expect(json).not.toContain('<');
    expect(JSON.parse(json)).toEqual(project);
    expect(html.endsWith('<script>app()</script></body></html>')).toBe(true);
  });

  it('数据里的 $& 等替换符号不会被展开', () => {
    const project = { name: "$& $' $`" };
    expect(JSON.parse(extractJson(buildOfflineHtml(TEMPLATE, project)))).toEqual(project);
  });

  it('模板没有占位标签或有多个时报错', () => {
    expect(() => buildOfflineHtml('<html></html>', {})).toThrow('实际找到 0 个');
    expect(() => buildOfflineHtml(TEMPLATE + PROJECT_PLACEHOLDER, {})).toThrow('多于 1');
  });
});

describe('toHtmlFileName', () => {
  it('替换非法字符，空名用默认名', () => {
    expect(toHtmlFileName('八爪鱼 · 线索/分配')).toBe('八爪鱼 · 线索_分配.html');
    expect(toHtmlFileName('  ')).toBe('pmap.html');
  });
});
