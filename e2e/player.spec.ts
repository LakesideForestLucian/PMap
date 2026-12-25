import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { buildOfflineHtml } from '../src/io/exportHtml';

const EXPECTED_COUNTS: [string, number, number][] = [
  ['扫码留资后由 Fellow 跟进', 8, 8],
  ['跨渠道重复留资', 6, 6],
  ['渠道超时重传', 4, 5],
  ['到店自建，本店无人跟进', 7, 9],
  ['Fellow 待定后转店', 5, 7],
  ['Fellow 确认失败', 3, 3],
  ['产品专家确认失败', 4, 4],
];

async function openSample(page: Page) {
  const template = readFileSync('build/viewer/viewer.html', 'utf8');
  const sample: unknown = JSON.parse(readFileSync('线索获取与分配.pmap.json', 'utf8'));
  const htmlPath = join(mkdtempSync(join(tmpdir(), 'pmap-player-')), 'sample.html');
  writeFileSync(htmlPath, buildOfflineHtml(template, sample));
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(pathToFileURL(htmlPath).href);
  await expect(page.locator('.pm-card')).toHaveCount(30);
}

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const wire = (page: Page, id: string) => page.locator(`.pm-wire[data-edge="${id}"]`);

test('7 条路径都能完整播放，计数和数据层一致', async ({ page }) => {
  await openSample(page);
  await page.getByRole('button', { name: '功能清单' }).click();
  await expect(page.getByTestId('catalog-summary')).toContainText('选择讲解路径后');

  for (const [name, count, steps] of EXPECTED_COUNTS) {
    await page.getByLabel('讲解路径').selectOption({ label: name });
    await expect(page.getByTestId('catalog-summary')).toContainText(`本路径涉及 ${count} 项`);
    await expect(page.locator('.pm-step-value')).toHaveText(`共 ${steps} 步`);
    for (let i = 1; i <= steps; i += 1) {
      await page.getByRole('button', { name: '下一步' }).click();
      await expect(page.locator('.pm-step-value')).toHaveText(`第 ${i} / ${steps} 步`);
      await expect(page.locator('.react-flow__node.pm-em-current').first()).toBeVisible();
    }
    await expect(page.getByRole('button', { name: '下一步' })).toBeDisabled();
  }
});

test('Fellow 待定后转店：Fellow 跟进卡亮两次，第 3 步强调黄线，第 4 步强调绿线', async ({ page }, testInfo) => {
  await openSample(page);
  await page.getByLabel('讲解路径').selectOption({ label: 'Fellow 待定后转店' });
  await expect(node(page, 'checkCall')).toHaveClass(/pm-em-path/);
  await expect(node(page, 'event')).toHaveClass(/pm-em-dim/);

  await page.getByRole('button', { name: '跳到第 2 步' }).click();
  await expect(node(page, 'checkCall')).toHaveClass(/pm-em-current/);
  await expect(node(page, 'fellow')).toHaveClass(/pm-em-walked/);

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.pm-step-value')).toHaveText('第 3 / 7 步');
  await expect(node(page, 'checkCall')).toHaveClass(/pm-em-current/);
  await expect(wire(page, 'e-checkcall-wait')).toHaveClass(/pm-wire-current/);
  await expect(wire(page, 'e-checkcall-wait')).toHaveAttribute('stroke', '#c58d00');
  await page.getByRole('button', { name: '线索分配' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('step3.png') });

  await page.keyboard.press('ArrowRight');
  await expect(wire(page, 'e-checkcall-consult')).toHaveClass(/pm-wire-current/);
  await expect(wire(page, 'e-checkcall-consult')).toHaveAttribute('stroke', '#16a34a');
  await expect(wire(page, 'e-checkcall-wait')).toHaveClass(/pm-wire-walked/);
  await expect(node(page, 'checkCall')).toHaveClass(/pm-em-walked/);
});

test('切换视角、开关面板不清空路径和进度；清单条目能定位卡片', async ({ page }, testInfo) => {
  await openSample(page);
  await page.getByLabel('讲解路径').selectOption({ label: 'Fellow 待定后转店' });
  await page.getByRole('button', { name: '跳到第 4 步' }).click();

  await page.getByRole('button', { name: '线索获取' }).click();
  await page.getByRole('button', { name: '功能清单' }).click();
  await page.getByRole('button', { name: '关闭面板' }).click();
  await page.getByRole('button', { name: '功能清单' }).click();
  await expect(page.getByLabel('讲解路径')).toHaveValue('p-fellow-transfer');
  await expect(page.locator('.pm-step-value')).toHaveText('第 4 / 7 步');
  await expect(page.getByTestId('catalog-summary')).toContainText('当前第 4 步涉及');

  const b0801 = page.locator('button.pm-item', { hasText: 'B08.01' });
  await expect(b0801).toHaveAttribute('title', /引用它的卡片：.*Fellow 跟进/);
  await b0801.click();
  await expect(page.locator('.react-flow__node.pm-located')).toHaveCount(2);
  await page.getByRole('button', { name: '线索分配' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: testInfo.outputPath('catalog.png') });
  await b0801.click();
  await expect(page.locator('.react-flow__node.pm-located')).toHaveCount(0);
});
