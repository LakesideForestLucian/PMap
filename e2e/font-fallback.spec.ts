import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { buildOfflineHtml } from '../src/io/exportHtml';

test('字体变化后卡片坐标不变，连线端点跟着卡片新尺寸走', async ({ page }) => {
  const template = readFileSync('build/viewer/viewer.html', 'utf8');
  const sample: unknown = JSON.parse(readFileSync('线索获取与分配.pmap.json', 'utf8'));
  const htmlPath = join(mkdtempSync(join(tmpdir(), 'pmap-font-')), 'sample.html');
  writeFileSync(htmlPath, buildOfflineHtml(template, sample));

  await page.goto(pathToFileURL(htmlPath).href);
  await expect(page.locator('.pm-card')).toHaveCount(30);
  await page.waitForTimeout(300);

  const receive = page.locator('.react-flow__node[data-id="receive"]');
  const wire = page.locator('.pm-wire[data-edge="e-contract-receive"]');
  const before = {
    transform: await receive.evaluate((el) => (el as HTMLElement).style.transform),
    height: await receive.evaluate((el) => (el as HTMLElement).offsetHeight),
    path: await wire.getAttribute('d'),
  };

  // 模拟换成字面更大的字体：正文变大，卡片变高。
  await page.addStyleTag({ content: '.pm-card { font-family: Georgia, serif !important; } .pm-prose { font-size: 22px !important; }' });
  await expect.poll(() => receive.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThan(before.height);
  await expect.poll(() => wire.getAttribute('d')).not.toBe(before.path);

  expect(await receive.evaluate((el) => (el as HTMLElement).style.transform)).toBe(before.transform);
  // 连线终点在 receive 左边中点：y = 卡片顶 + 新高度 / 2
  const after = await page.evaluate(() => {
    const node = document.querySelector<HTMLElement>('.react-flow__node[data-id="receive"]');
    const path = document.querySelector<SVGPathElement>('.pm-wire[data-edge="e-contract-receive"]');
    if (!node || !path) throw new Error('找不到 receive 卡片或 e-contract-receive 连线');
    const match = node.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
    const end = path.getPointAtLength(path.getTotalLength());
    return { midY: Number(match?.[2]) + node.offsetHeight / 2, endY: end.y };
  });
  expect(Math.abs(after.endY - after.midY)).toBeLessThan(1);
});
