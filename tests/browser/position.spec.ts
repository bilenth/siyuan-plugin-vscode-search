import { expect, test, type Page } from '@playwright/test';

const box = async (page: Page) => (await page.locator('.vsf-widget').boundingBox())!;
const mode = (page: Page) => page.getByRole('combobox', { name: '悬浮框位置', exact: true });
const remember = (page: Page) => page.getByRole('checkbox', { name: '记住上次位置', exact: true });
async function drag(page: Page, x: number, y: number, dx: number, dy: number, release = true) {
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 3 });
  if (release) await page.mouse.up();
}
async function move(page: Page, dx: number, dy: number, release = true) {
  await settled(page);
  const row = (await page.locator('.vsf-replace-row').boundingBox())!;
  await drag(page, row.x + row.width - 15, row.y + row.height / 2, dx, dy, release);
}
async function settled(page: Page) {
  await page.locator('.vsf-widget').evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
}
async function contained(page: Page) {
  const rect = await box(page), layout = (await page.locator('.layout').boundingBox())!;
  expect(rect.x).toBeGreaterThanOrEqual(layout.x + 8); expect(rect.y).toBeGreaterThanOrEqual(layout.y + 8);
  expect(rect.x + rect.width).toBeLessThanOrEqual(layout.x + layout.width - 8);
  expect(rect.y + rect.height).toBeLessThanOrEqual(layout.y + layout.height - 8);
}

test.beforeEach(async ({ page }) => { await page.goto('/'); });

test('单行面板无顶部拖动栏，计数旁的空白可拖动也可单击跳转', async ({ page }) => {
  await page.locator('#find').click(); await settled(page);
  await expect(page.locator('.vsf-move-handle')).toHaveCount(0);
  const find = page.locator('.vsf-find-row textarea');
  const blank = async () => {
    const area = (await page.locator('.vsf-count-area').boundingBox())!;
    return { x: area.x + area.width - 5, y: area.y + area.height / 2 };
  };
  const initial = await box(page);
  expect(initial.height).toBe(34);
  await find.fill('无匹配内容');
  await expect(page.locator('.vsf-count')).toHaveText('无结果');
  const disabled = await blank();
  await drag(page, disabled.x, disabled.y, -80, 60);
  expect(await box(page)).toEqual({ ...initial, x: initial.x - 80, y: initial.y + 60 });
  await find.fill('hello');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 7');
  const active = await blank();
  await drag(page, active.x, active.y, -90, 50);
  const moved = await box(page);
  expect(moved).toEqual({ ...initial, x: initial.x - 170, y: initial.y + 110 });
  await expect(page.locator('.vsf-match-number')).toBeHidden();
  await expect(find).toBeFocused();
  const click = await blank();
  await drag(page, click.x, click.y, 1, 1);
  await expect(page.locator('.vsf-match-number')).toBeFocused();
  expect(await box(page)).toEqual(moved);
});

test('边缘留白可拖动，选中文字、操作按钮和计数文字不移动面板', async ({ page }) => {
  await page.locator('#find').click(); await settled(page);
  const initial = await box(page);
  await drag(page, initial.x + 120, initial.y + 2, -140, 65);
  const moved = await box(page);
  expect(moved).toEqual({ ...initial, x: initial.x - 140, y: initial.y + 65 });
  const find = page.locator('.vsf-find-row textarea');
  await find.fill('hello'); await expect(page.locator('.vsf-count')).toHaveText('1 / 7');
  const field = (await find.boundingBox())!;
  await drag(page, field.x + 7, field.y + 8, 45, 0);
  expect(await find.evaluate((element: HTMLTextAreaElement) => element.selectionEnd - element.selectionStart)).toBeGreaterThan(0);
  for (const selector of ['.vsf-count span', '.vsf-expand svg', '[data-action=next]', '[data-action=regex]']) {
    const rect = (await page.locator(selector).boundingBox())!;
    await drag(page, rect.x + rect.width / 2, rect.y + rect.height / 2, -80, 70);
    expect(await box(page)).toEqual(moved);
  }
});

test('切换固定和自由模式立即生效，不记忆时重开回到右上角', async ({ page }) => {
  await remember(page).uncheck();
  await mode(page).selectOption('fixed'); await expect(remember(page)).toBeDisabled();
  await page.locator('#replace').click(); await settled(page);
  const fixed = await box(page); expect(fixed.height).toBe(62);
  await move(page, -90, 50); expect(await box(page)).toEqual(fixed);
  await mode(page).selectOption('free'); await expect(remember(page)).toBeEnabled(); await expect(remember(page)).not.toBeChecked();
  const initial = await box(page);
  expect(initial).toEqual(fixed);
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

test('默认可自由拖动并跨关闭和重载恢复位置，关闭记忆立即清除持久化坐标', async ({ page }) => {
  await expect(mode(page)).toHaveValue('free'); await expect(remember(page)).toBeChecked();
  await page.locator('#replace').click();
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

test('面板拖动、方向键和左侧调宽都受四边停靠栏限制', async ({ page }) => {
  await page.addStyleTag({ content: '.layout{position:fixed;inset:68px 56px 38px 44px;height:auto}' });
  await page.locator('#replace').click();
  const widget = page.locator('.vsf-widget');
  await move(page, -2000, -2000);
  expect(await box(page)).toMatchObject({ x: 52, y: 76 });
  await widget.press('Shift+ArrowLeft'); await widget.press('ArrowUp');
  expect(await box(page)).toMatchObject({ x: 52, y: 76 });
  await move(page, 2000, 2000);
  const corner = await box(page);
  expect(corner.x + corner.width).toBe(1216);
  expect(corner.y + corner.height).toBe(854);
  await widget.press('ArrowRight'); await widget.press('Shift+ArrowDown');
  expect(await box(page)).toEqual(corner);
  const sash = page.locator('.vsf-sash');
  await drag(page, corner.x + 2, corner.y + 20, -2000, 0);
  expect(await box(page)).toMatchObject({ x: 52, width: 1164 });
  await sash.dblclick(); expect((await box(page)).width).toBe(419);
  await sash.dblclick(); expect(await box(page)).toMatchObject({ x: 52, width: 1164 });
  await contained(page);
});

test('恢复旧坐标和停靠栏动态改变时，面板随布局收回且限制多行高度', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('vsf-demo', JSON.stringify({ position: { x: 8, y: 8 } })));
  await page.reload();
  await page.addStyleTag({ content: '.layout{position:fixed;inset:65px 50px 40px 40px;height:auto}.protyle{position:fixed;inset:80px}' });
  await page.locator('#replace').click(); await settled(page);
  expect(await box(page)).toMatchObject({ x: 48, y: 73 });
  const layout = page.locator('.layout');
  await layout.evaluate(el => el.style.inset = '92px 50px 40px 60px');
  await expect.poll(() => box(page)).toMatchObject({ x: 68, y: 100 });
  await move(page, 2000, 2000);
  await layout.evaluate(el => el.style.inset = '92px 160px 120px 60px');
  await expect.poll(async () => (await box(page)).y + (await box(page)).height).toBe(772);
  await contained(page);
  await page.locator('.vsf-find-row textarea').fill('多行查询\n'.repeat(20));
  await layout.evaluate(el => el.style.inset = '92px 160px 690px 740px');
  await expect.poll(async () => (await box(page)).width).toBe(364);
  await contained(page);
});

test('拖动、窗口缩小、多行输入以及恢复屏幕外坐标均限制在可见范围', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('vsf-demo', JSON.stringify({ settings: { positionMode: 'free', rememberPosition: true }, position: { x: 50000, y: 50000 } })));
  await page.reload(); await page.locator('#replace').click(); await settled(page); await contained(page);
  await move(page, -2000, -2000); expect((await box(page)).x).toBe(8); expect((await box(page)).y).toBe(66);
  await move(page, 2000, 2000); await contained(page);
  await page.setViewportSize({ width: 600, height: 400 });
  await expect.poll(async () => (await box(page)).x + (await box(page)).width).toBeLessThanOrEqual(592); await contained(page);
  await page.getByRole('textbox', { name: '查找', exact: true }).fill('多行查询\n'.repeat(20)); await contained(page);
  await page.setViewportSize({ width: 400, height: 160 });
  await expect.poll(async () => (await box(page)).height).toBeLessThanOrEqual(86); await contained(page);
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

test('面板获得焦点时支持键盘微调，拖动过程中切回固定模式可立即取消', async ({ page }) => {
  await mode(page).selectOption('free'); await page.locator('#replace').click(); await move(page, -150, 100);
  const widget = page.locator('.vsf-widget');
  const before = await box(page);
  await page.locator('.vsf-find-row textarea').press('Shift+Tab'); await page.keyboard.press('Shift+Tab');
  await expect(widget).toBeFocused();
  await widget.press('ArrowRight'); await widget.press('Shift+ArrowDown');
  expect((await box(page)).x).toBe(before.x + 1); expect((await box(page)).y).toBe(before.y + 10);
  await move(page, -80, 52, false); await expect(widget).toHaveClass(/vsf-moving/);
  await mode(page).selectOption('fixed'); await page.mouse.up();
  await expect(widget).not.toHaveClass(/vsf-moving/);
  await expect(widget).not.toHaveAttribute('tabindex', '0'); expect((await box(page)).height).toBe(62);
  await mode(page).selectOption('free'); await move(page, -50, 50); await contained(page);
});

test('拖动过程中关闭会清理指针捕获，记忆位置仍能在重开后恢复', async ({ page }) => {
  await mode(page).selectOption('free'); await remember(page).check(); await page.locator('#replace').click();
  await settled(page);
  await move(page, -200, 100, false);
  const moved = await box(page); await page.keyboard.press('Escape');
  await expect(page.locator('.vsf-widget-viewport')).toHaveCount(0);
  await page.mouse.move(100, 100); await page.mouse.up();
  await page.locator('#replace').click(); await settled(page); expect(await box(page)).toEqual(moved);
  await move(page, -40, 30); expect((await box(page)).x).toBe(moved.x - 40);
});
