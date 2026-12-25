import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { buildOfflineHtml } from '../src/io/exportHtml';

function writeSampleHtml(): string {
  const template = readFileSync('build/viewer/viewer.html', 'utf8');
  const sample: unknown = JSON.parse(readFileSync('线索获取与分配.pmap.json', 'utf8'));
  const htmlPath = join(mkdtempSync(join(tmpdir(), 'pmap-font-')), 'sample.html');
  writeFileSync(htmlPath, buildOfflineHtml(template, sample));
  return htmlPath;
}

test('回退字体下：连线端点贴边、样例卡片不重叠、「线索跟进」视角能看到两张跟进卡', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(pathToFileURL(writeSampleHtml()).href);
  await expect(page.locator('.pm-card')).toHaveCount(30);
  await page.addStyleTag({ content: '.pm-card, .pm-card * { font-family: sans-serif !important; }' });
  await page.waitForTimeout(500);

  const report = await page.evaluate(() => {
    type Box = { id: string; x: number; y: number; w: number; h: number };
    const boxes = new Map<string, Box>();
    for (const el of document.querySelectorAll<HTMLElement>('.react-flow__node')) {
      const m = el.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
      const id = el.dataset.id ?? '';
      boxes.set(id, { id, x: Number(m?.[1]), y: Number(m?.[2]), w: el.offsetWidth, h: el.offsetHeight });
    }
    const anchor = (b: Box, side: string) =>
      ({
        top: { x: b.x + b.w / 2, y: b.y },
        right: { x: b.x + b.w, y: b.y + b.h / 2 },
        bottom: { x: b.x + b.w / 2, y: b.y + b.h },
        left: { x: b.x, y: b.y + b.h / 2 },
      })[side] ?? { x: NaN, y: NaN };
    const sides = JSON.parse(document.getElementById('pmap-project')?.textContent ?? '{}').diagrams[0].edges as {
      id: string; source: string; target: string; fromSide: string; toSide: string;
    }[];
    const offEdge: string[] = [];
    for (const link of sides) {
      const path = document.querySelector<SVGPathElement>(`.pm-wire[data-edge="${link.id}"]`);
      const source = boxes.get(link.source);
      const target = boxes.get(link.target);
      if (!path || !source || !target) {
        offEdge.push(`${link.id}: 找不到连线或卡片`);
        continue;
      }
      const start = path.getPointAtLength(0);
      const end = path.getPointAtLength(path.getTotalLength());
      const a = anchor(source, link.fromSide);
      const b = anchor(target, link.toSide);
      // 连接点是 14px 的圆，中心在卡边上，所以端点离边中点最多约 7px。
      if (Math.hypot(start.x - a.x, start.y - a.y) > 8) offEdge.push(`${link.id} 起点离卡边 ${Math.hypot(start.x - a.x, start.y - a.y).toFixed(1)}px`);
      if (Math.hypot(end.x - b.x, end.y - b.y) > 8) offEdge.push(`${link.id} 终点离卡边 ${Math.hypot(end.x - b.x, end.y - b.y).toFixed(1)}px`);
    }
    const overlaps: string[] = [];
    const list = [...boxes.values()];
    list.forEach((p, i) =>
      list.slice(i + 1).forEach((q) => {
        if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) overlaps.push(`${p.id} × ${q.id}`);
      }),
    );
    const isAllFinite = list.every((b) => [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0);
    return { offEdge, overlaps, checkedEdges: sides.length, cardCount: list.length, isAllFinite };
  });
  expect(report).toMatchObject({ checkedEdges: 34, cardCount: 30, isAllFinite: true });
  expect(report.offEdge).toEqual([]);
  expect(report.overlaps).toEqual([]);

  await page.getByRole('button', { name: '线索跟进' }).click();
  await page.waitForTimeout(600);
  for (const id of ['checkCall', 'follow']) {
    const box = await page.locator(`.react-flow__node[data-id="${id}"]`).boundingBox();
    expect(box, `${id} 应在画面内`).not.toBeNull();
    if (!box) continue;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1600);
    expect(box.y + box.height).toBeLessThanOrEqual(1000);
  }
  await page.screenshot({ path: testInfo.outputPath('fallback-follow.png') });
});

test('字体变化后卡片坐标不变，连线端点跟着卡片新尺寸走', async ({ page }) => {
  await page.goto(pathToFileURL(writeSampleHtml()).href);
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
