import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';

test('导出的 HTML 放到空目录、断网后可以打开，且没有外部请求', async ({ page, browser }) => {
  await page.goto('/editor.html');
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
  await expect(offlinePage.locator('[data-card="event"]')).toContainText('活动扫码留资');
  expect(externalRequests).toEqual([]);
  await offlineContext.close();
});
