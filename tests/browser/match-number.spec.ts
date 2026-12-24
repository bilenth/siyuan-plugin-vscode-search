import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vsf-demo', JSON.stringify({ settings: { seed: 'never', positionMode: 'fixed' } })));
  await page.goto('/');
  await page.locator('[data-node-id="p1"] [contenteditable]').evaluate(element => {
    element.textContent = Array.from({ length: 24 }, (_, i) => `Wire ${i + 1}`).join('，');
  });
  await page.locator('#replace').click();
  await page.getByRole('textbox', { name: '查找', exact: true }).fill('Wire');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 24');
  await page.locator('.vsf-widget').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
});

test('序号在第一行内编辑，两位宽等高，跳转前后布局稳定', async ({ page }) => {
  const widget = page.locator('.vsf-widget'), find = page.getByRole('textbox', { name: '查找', exact: true });
  const counter = page.locator('.vsf-count'), number = page.getByRole('textbox', { name: '匹配序号', exact: true });
  const before = { widget: await widget.boundingBox(), find: await find.locator('..').boundingBox(), next: await page.locator('[data-action=next]').boundingBox() };
  await counter.click();
  await expect(number).toBeFocused(); await expect(number).toHaveValue('1');
  expect(await number.evaluate(element => [(element as HTMLInputElement).selectionStart, (element as HTMLInputElement).selectionEnd])).toEqual([0, 1]);
  await number.fill('12');
  await expect(page.locator('.vsf-count-total')).toHaveText('/ 24');
  const input = (await number.boundingBox())!;
  expect(input.height).toBe(25); expect(input.y).toBe(before.find!.y);
  expect(input.height).toBe((await page.locator('.vsf-replace-row .vsf-field').boundingBox())!.height);
  expect(input.width).toBeGreaterThan(25); expect(input.width).toBeLessThan(35);
  expect(await widget.boundingBox()).toEqual(before.widget);
  expect(await find.locator('..').boundingBox()).toEqual(before.find);
  expect(await page.locator('[data-action=next]').boundingBox()).toEqual(before.next);
  await expect(page.locator('.vsf-goto')).toHaveCount(0);
  await page.locator('#theme').selectOption('light');
  await page.screenshot({ path: 'artifacts/preview-match-number.png' });
  await number.press('Enter');
  await expect(counter).toHaveText('12 / 24'); await expect(number).toBeHidden(); await expect(find).toBeFocused();
  expect(await widget.boundingBox()).toEqual(before.widget);
  await find.press('Enter'); await expect(counter).toHaveText('13 / 24');
});

test('计数右侧空白也能进入编辑，Esc 与失焦取消且保留查找框', async ({ page }) => {
  const counter = page.locator('.vsf-count'), number = page.getByRole('textbox', { name: '匹配序号', exact: true });
  const area = (await page.locator('.vsf-count-area').boundingBox())!;
  await page.mouse.click(area.x + area.width - 2, area.y + area.height / 2);
  await expect(number).toBeFocused(); await number.fill('18');
  await page.mouse.click(area.x + area.width - 2, area.y + area.height / 2);
  await expect(number).toBeFocused(); await expect(number).toHaveValue('18');
  await number.press('Escape');
  await expect(counter).toHaveText('1 / 24'); await expect(counter).toBeVisible();
  await expect(page.locator('.vsf-widget')).toBeVisible();
  await expect(page.getByRole('textbox', { name: '查找', exact: true })).toBeFocused();
  await counter.click(); await number.fill('20');
  const replacement = page.getByRole('textbox', { name: '替换', exact: true });
  await replacement.click(); await expect(replacement).toBeFocused();
  await expect(number).toBeHidden(); await expect(counter).toHaveText('1 / 24');
  await counter.click(); await expect(number).toHaveValue('1');
  await number.press('Tab'); await expect(number).toBeHidden();
  await expect(page.locator('[data-action=previous]')).toBeFocused();
});

test('无效序号不跳转或增高，负数及三位数仍可定位', async ({ page }) => {
  const counter = page.locator('.vsf-count'), number = page.getByRole('textbox', { name: '匹配序号', exact: true });
  await counter.click();
  for (const value of ['', '0', '25', '-25', '1.5', 'abc']) {
    await number.fill(value); await number.press('Enter');
    await expect(number).toBeFocused(); await expect(number).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.vsf-message')).toBeHidden();
    expect((await page.locator('.vsf-widget').boundingBox())!.height).toBe(62);
  }
  await number.fill('-1'); await expect(number).toHaveAttribute('aria-invalid', 'false');
  await number.press('Enter'); await expect(counter).toHaveText('24 / 24');
  await page.locator('[data-node-id="p1"] [contenteditable]').evaluate(element => { element.textContent = 'Wire '.repeat(124); });
  await expect(counter).toHaveText('24 / 24');
  await counter.click();
  await expect(page.locator('.vsf-count-total')).toHaveText('/ 124');
  await number.fill('120'); await number.press('Enter');
  await expect(counter).toHaveText('120 / 124');
});

test('正文变化后不使用旧匹配序号跳转', async ({ page }) => {
  const counter = page.locator('.vsf-count'), number = page.getByRole('textbox', { name: '匹配序号', exact: true });
  await counter.click(); await number.fill('20');
  await number.evaluate(element => {
    document.querySelector('[data-node-id="p1"] [contenteditable]')!.textContent = 'Wire Wire Wire';
    // 正文修改后立即提交，控制器必须先检查正文版本。
    queueMicrotask(() => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
  });
  await expect(counter).toHaveText('1 / 3'); await expect(number).toBeHidden();
  await expect(page.getByRole('textbox', { name: '查找', exact: true })).toBeFocused();
  await expect(page.locator('.vsf-message')).toBeHidden();
});

test('编辑序号时缩小窗口仍可提交，不越出面板', async ({ page }) => {
  const counter = page.locator('.vsf-count'), number = page.getByRole('textbox', { name: '匹配序号', exact: true });
  await counter.click(); await number.fill('12');
  await page.setViewportSize({ width: 600, height: 900 });
  await expect(number).toBeVisible();
  const area = (await page.locator('.vsf-count-editor').boundingBox())!;
  const widget = (await page.locator('.vsf-widget').boundingBox())!;
  expect(area.x).toBeGreaterThan(widget.x); expect(area.x + area.width).toBeLessThan(widget.x + widget.width);
  await expect(page.locator('[data-action=next]')).toBeHidden();
  await number.press('Enter');
  await expect(counter).toHaveText('12 / 24'); await expect(number).toBeHidden();
  await expect(page.locator('[data-action=next]')).toBeVisible();
});
