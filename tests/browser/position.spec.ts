import { expect, test, type Page } from '@playwright/test';

const box = async (page: Page) => (await page.locator('.vsf-widget').boundingBox())!;
const mode = (page: Page) => page.getByRole('combobox', { name: '悬浮框位置', exact: true });
const remember = (page: Page) => page.getByRole('checkbox', { name: '记住上次位置', exact: true });
async function move(page: Page, dx: number, dy: number) {
  const handle = page.getByRole('button', { name: '移动查找框', exact: true });
  await handle.hover(); const rect = (await handle.boundingBox())!;
  const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 3 }); await page.mouse.up();
}
async function settled(page: Page) {
  await page.locator('.vsf-widget').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
}
async function contained(page: Page) {
  const rect = await box(page), viewport = page.viewportSize()!;
  expect(rect.x).toBeGreaterThanOrEqual(8); expect(rect.y).toBeGreaterThanOrEqual(8);
  expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width - 8);
  expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height - 8);
}

test.beforeEach(async ({ page }) => { await page.goto('/'); });

test('默认固定，切换自由模式立即生效，不记忆时重开回到右上角', async ({ page }) => {
  await expect(mode(page)).toHaveValue('fixed'); await expect(remember(page)).toBeDisabled();
  await page.locator('#replace').click(); await settled(page);
  const fixed = await box(page); expect(fixed.height).toBe(62);
  await expect(page.getByRole('button', { name: '移动查找框' })).toBeHidden();
  await mode(page).selectOption('free'); await expect(remember(page)).toBeEnabled(); await expect(remember(page)).not.toBeChecked();
  const initial = await box(page);
  await move(page, -200, 140); const moved = await box(page);
  expect(moved.x).toBeCloseTo(initial.x - 200, 0); expect(moved.y).toBeCloseTo(initial.y + 140, 0);
  const find = page.getByRole('textbox', { name: '查找', exact: true }); await find.fill('hello');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 7');
  await find.press('Enter'); await expect(page.locator('.vsf-count')).toHaveText('2 / 7');
  expect(await box(page)).toEqual(moved);
  await page.screenshot({ path: 'artifacts/preview-free.png' });
  await find.press('Escape'); await page.locator('#replace').click(); await settled(page);
  expect(await box(page)).toEqual(initial);
  await mode(page).selectOption('fixed'); expect(await box(page)).toEqual(fixed);
});

test('记忆位置跨关闭和重载恢复，关闭记忆立即清除持久化坐标', async ({ page }) => {
  await mode(page).selectOption('free'); await remember(page).check(); await page.locator('#replace').click();
  await settled(page); const initial = await box(page);
  await move(page, -240, 180); const moved = await box(page);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vsf-demo')!).position)).toEqual({ x: moved.x, y: moved.y });
  await page.keyboard.press('Escape'); await page.locator('#replace').click(); await settled(page); expect(await box(page)).toEqual(moved);
  await page.reload(); await expect(mode(page)).toHaveValue('free'); await expect(remember(page)).toBeChecked();
  await page.locator('#replace').click(); await settled(page); expect(await box(page)).toEqual(moved);
  await remember(page).uncheck(); expect(await box(page)).toEqual(moved);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vsf-demo')!).position)).toBeUndefined();
  await page.getByRole('textbox', { name: '查找', exact: true }).focus(); await page.keyboard.press('Escape');
  await page.locator('#replace').click(); await settled(page); expect(await box(page)).toEqual(initial);
});

test('拖动、窗口缩小、多行输入以及恢复屏幕外坐标均限制在可见范围', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('vsf-demo', JSON.stringify({ settings: { positionMode: 'free', rememberPosition: true }, position: { x: 50000, y: 50000 } })));
  await page.reload(); await page.locator('#replace').click(); await settled(page); await contained(page);
  await move(page, -2000, -2000); expect((await box(page)).x).toBe(8); expect((await box(page)).y).toBe(8);
  await move(page, 2000, 2000); await contained(page);
  await page.setViewportSize({ width: 600, height: 400 });
  await expect.poll(async () => (await box(page)).x + (await box(page)).width).toBeLessThanOrEqual(592); await contained(page);
  await page.getByRole('textbox', { name: '查找', exact: true }).fill('多行查询\n'.repeat(20)); await contained(page);
  await page.setViewportSize({ width: 400, height: 160 });
  await expect.poll(async () => (await box(page)).height).toBeLessThanOrEqual(144); await contained(page);
});

test('自由模式左侧调宽固定右边界，不把调宽操作当作移动', async ({ page }) => {
  await mode(page).selectOption('free'); await page.locator('#replace').click(); await move(page, -200, 120);
  const before = await box(page), sash = page.locator('.vsf-sash'); await sash.hover(); const handle = (await sash.boundingBox())!;
  await page.mouse.move(handle.x + 2, handle.y + 30); await page.mouse.down(); await page.mouse.move(handle.x - 38, handle.y + 60); await page.mouse.up();
  const after = await box(page);
  expect(after.width).toBe(before.width + 40); expect(after.x + after.width).toBe(before.x + before.width); expect(after.y).toBe(before.y);
  await sash.dblclick(); const reset = await box(page);
  expect(reset.width).toBe(419); expect(reset.x + reset.width).toBe(before.x + before.width);
});

test('拖动条支持键盘微调，拖动过程中切回固定模式可立即取消', async ({ page }) => {
  await mode(page).selectOption('free'); await page.locator('#replace').click(); await move(page, -150, 100);
  const handle = page.getByRole('button', { name: '移动查找框', exact: true });
  const before = await box(page); await handle.focus(); await handle.press('ArrowRight'); await handle.press('Shift+ArrowDown');
  expect((await box(page)).x).toBe(before.x + 1); expect((await box(page)).y).toBe(before.y + 10);
  const rect = (await handle.boundingBox())!; await page.mouse.move(rect.x + 30, rect.y + 8); await page.mouse.down(); await page.mouse.move(rect.x - 50, rect.y + 60);
  await mode(page).selectOption('fixed'); await page.mouse.up();
  await expect(page.locator('.vsf-widget')).not.toHaveClass(/vsf-moving/);
  await expect(handle).toBeHidden(); expect((await box(page)).height).toBe(62);
  await mode(page).selectOption('free'); await move(page, -50, 50); await contained(page);
});

test('拖动过程中关闭会清理指针捕获，记忆位置仍能在重开后恢复', async ({ page }) => {
  await mode(page).selectOption('free'); await remember(page).check(); await page.locator('#replace').click();
  await settled(page);
  const handle = page.getByRole('button', { name: '移动查找框', exact: true }); const rect = (await handle.boundingBox())!;
  await page.mouse.move(rect.x + 100, rect.y + 8); await page.mouse.down(); await page.mouse.move(rect.x - 100, rect.y + 108);
  const moved = await box(page); await page.keyboard.press('Escape');
  await expect(page.locator('.vsf-widget-viewport')).toHaveCount(0);
  await page.mouse.move(100, 100); await page.mouse.up();
  await page.locator('#replace').click(); await settled(page); expect(await box(page)).toEqual(moved);
  await move(page, -40, 30); expect((await box(page)).x).toBe(moved.x - 40);
});
