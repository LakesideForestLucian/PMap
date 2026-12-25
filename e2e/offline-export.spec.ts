import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

test('导出前提示「只读不等于脱敏」，取消则不下载', async ({ page }) => {
  await page.goto('/editor.html');
  let message = '';
  page.once('dialog', (dialog) => {
    message = dialog.message();
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: '导出离线 HTML' }).click();
  await expect(page.getByRole('status')).toHaveText('已取消导出');
  expect(message).toContain('只读不等于脱敏');
});

test('导出的 HTML 放到空目录、断网后可以打开并播放，且没有外部请求', async ({ page, browser }) => {
  await page.goto('/editor.html');
  page.once('dialog', (dialog) => void dialog.accept());
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出离线 HTML' }).click();
  const download = await downloadPromise;

  const emptyDir = mkdtempSync(join(tmpdir(), 'pmap-offline-'));
  const htmlPath = join(emptyDir, download.suggestedFilename());
  await download.saveAs(htmlPath);
  expect(readdirSync(emptyDir)).toEqual([download.suggestedFilename()]);

  const offlineContext = await browser.newContext({ offline: true });
  const offlinePage = await offlineContext.newPage();
  const externalRequests: string[] = [];
  offlinePage.on('request', (request) => {
    if (!request.url().startsWith('file:') && !request.url().startsWith('data:')) {
      externalRequests.push(request.url());
    }
  });

  await offlinePage.goto(pathToFileURL(htmlPath).href);
  await expect(offlinePage.getByText('八爪鱼 · 线索获取、分配与跟进')).toBeVisible();
  await expect(offlinePage.locator('.pm-card')).toHaveCount(30);
  await expect(offlinePage.locator('.pm-wire')).toHaveCount(34);

  await offlinePage.getByRole('button', { name: '功能清单' }).click();
  await offlinePage.getByLabel('讲解路径').selectOption({ label: 'Fellow 待定后转店' });
  await expect(offlinePage.getByTestId('catalog-summary')).toContainText('本路径涉及 5 项');
  await offlinePage.getByRole('button', { name: '自动播放' }).click();
  await expect(offlinePage.locator('.pm-step-value')).toHaveText('第 1 / 7 步');
  await expect(offlinePage.locator('.pm-step-value')).toHaveText('第 2 / 7 步', { timeout: 4000 });

  expect(externalRequests).toEqual([]);
  await offlineContext.close();
});
