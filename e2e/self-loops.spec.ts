import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import { buildOfflineHtml } from '../src/io/exportHtml';
import type { Project, Side } from '../src/model/types';

const COMBOS: [Side, Side][] = [
  ['top', 'left'], ['top', 'right'], ['right', 'top'], ['right', 'bottom'],
  ['bottom', 'right'], ['bottom', 'left'], ['left', 'bottom'], ['left', 'top'],
];

function makeSelfLoopProject(): Project {
  const nodes = COMBOS.map(([from, to], index) => ({
    id: `n-${from}-${to}`,
    typeId: 'card',
    title: `${from} → ${to}`,
    x: (index % 4) * 640,
    y: Math.floor(index / 4) * 480,
    values: { note: '自环检查卡片，正文两行左右，让卡片有一定高度。' },
  }));
  return {
    schemaVersion: 1,
    id: 'self-loops',
    name: '自环 8 种组合',
    homeDiagramId: 'd',
    tables: [],
    cardTypes: [
      {
        id: 'card',
        name: '检查',
        color: '#546773',
        badge: '检查',
        fields: [{ id: 'note', label: '说明', type: 'longtext' }],
        displayFields: ['note'],
      },
    ],
    edgeTypes: [{ id: 'wait', name: '待定', color: '#c58d00', dashed: false, icon: 'clock' }],
    diagrams: [
      {
        id: 'd',
        name: '自环',
        views: [],
        nodes,
        edges: COMBOS.map(([from, to]) => ({
          id: `e-${from}-${to}`,
          source: `n-${from}-${to}`,
          target: `n-${from}-${to}`,
          fromSide: from,
          toSide: to,
          typeId: 'wait',
        })),
        paths: [],
      },
    ],
  };
}

test('8 种自环组合都画在卡片外面', async ({ page }, testInfo) => {
  const template = readFileSync('build/viewer/viewer.html', 'utf8');
  const htmlPath = join(mkdtempSync(join(tmpdir(), 'pmap-loops-')), 'loops.html');
  writeFileSync(htmlPath, buildOfflineHtml(template, makeSelfLoopProject()));

  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto(pathToFileURL(htmlPath).href);
  await expect(page.locator('.pm-wire')).toHaveCount(8);
  await page.waitForTimeout(500);

  // 在画布坐标里比较：采样路径上的点，检查是否落进卡片内部（留 1px 容差）。
  const violations = await page.evaluate(() => {
    const problems: string[] = [];
    for (const wire of document.querySelectorAll<SVGPathElement>('.pm-wire')) {
      const edgeId = wire.dataset.edge ?? '';
      const nodeId = edgeId.replace(/^e-/, 'n-');
      const nodeEl = document.querySelector<HTMLElement>(`.react-flow__node[data-id="${nodeId}"]`);
      const match = nodeEl?.style.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
      if (!nodeEl || !match) {
        problems.push(`${edgeId}: 找不到卡片 ${nodeId}`);
        continue;
      }
      const [x, y] = [Number(match[1]), Number(match[2])];
      const [w, h] = [nodeEl.offsetWidth, nodeEl.offsetHeight];
      const total = wire.getTotalLength();
      for (let i = 0; i <= 200; i += 1) {
        const p = wire.getPointAtLength((total * i) / 200);
        if (p.x > x + 1 && p.x < x + w - 1 && p.y > y + 1 && p.y < y + h - 1) {
          problems.push(`${edgeId}: 点 (${p.x.toFixed(1)}, ${p.y.toFixed(1)}) 在卡片内部`);
          break;
        }
      }
    }
    return problems;
  });
  await page.screenshot({ path: testInfo.outputPath('self-loops.png') });
  expect(violations).toEqual([]);
});
