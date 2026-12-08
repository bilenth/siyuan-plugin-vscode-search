import { expect, test, type Locator } from '@playwright/test';

const sashColor = (sash: Locator) => sash.evaluate(element => getComputedStyle(element, '::before').backgroundColor);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vsf-demo', JSON.stringify({ settings: { seed: 'never' } })));
  await page.goto('/');
});

test('展开布局对齐参考截图，结果计数从左侧起排', async ({ page }) => {
  await page.locator('#replace').click();
  const widget = page.locator('.vsf-widget');
  await widget.evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
  const geometry = await widget.evaluate(element => {
    const origin = element.getBoundingClientRect();
    const box = (selector: string) => {
      const rect = element.querySelector(selector)!.getBoundingClientRect();
      return { x: rect.left - origin.left, y: rect.top - origin.top, width: rect.width, height: rect.height };
    };
    return { width: origin.width, height: origin.height, find: box('.vsf-find-row .vsf-field'), replace: box('.vsf-replace-row .vsf-field'), toggle: box('.vsf-expand'), close: box('.vsf-close') };
  });
  // 参考图约为 150% 比例，以下坐标还原到 CSS px；允许亚像素舍入。
  expect(geometry.width).toBe(419); expect(geometry.height).toBe(62);
  expect(geometry.find).toEqual({ x: 27, y: 4, width: 216, height: 25 });
  expect(geometry.replace).toEqual({ x: 27, y: 32, width: 216, height: 25 });
  expect(geometry.toggle.x + geometry.toggle.width / 2).toBeCloseTo(14, 0);
  expect(geometry.toggle.y + geometry.toggle.height / 2).toBeCloseTo(31, 0);
  expect(geometry.close.x + geometry.close.width / 2).toBeCloseTo(403, 0);
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  const counter = page.locator('.vsf-count');
  for (const [query, count] of [['vsf', '无结果'], ['第一行', '1 / 1']]) {
    await find.fill(query); await expect(counter).toHaveText(count);
    const left = await counter.evaluate(element => {
      const range = document.createRange(); range.selectNodeContents(element);
      return range.getBoundingClientRect().left - element.getBoundingClientRect().left;
    });
    expect(left).toBeCloseTo(2, 0);
  }
  await page.locator('.vsf-expand').click();
  expect((await widget.boundingBox())!.height).toBe(34);
});

test('左侧拖动栏悬停高亮，拖动离开栏位后保持高亮并固定右边界', async ({ page }) => {
  await page.locator('#replace').click();
  const widget = page.locator('.vsf-widget'), sash = page.locator('.vsf-sash');
  await sash.hover(); await expect.poll(() => sashColor(sash)).toBe('rgb(0, 120, 212)');
  const before = (await widget.boundingBox())!, handle = (await sash.boundingBox())!;
  expect(handle.width).toBe(4);
  await page.mouse.move(handle.x + 2, handle.y + 15); await page.mouse.down();
  await page.mouse.move(handle.x - 78, handle.y + 100);
  await expect(sash).toHaveClass(/vsf-dragging/);
  await expect.poll(() => sashColor(sash)).toBe('rgb(0, 120, 212)');
  const after = (await widget.boundingBox())!;
  expect(after.width - before.width).toBe(80);
  expect(after.x + after.width).toBeCloseTo(before.x + before.width, 0);
  await page.mouse.up(); await expect(sash).not.toHaveClass(/vsf-dragging/);
  await expect.poll(() => sashColor(sash)).toBe('rgb(49, 49, 49)');
});

test('关闭时向上收起且立即清理交互与高亮，动画外壳随后移除', async ({ page }) => {
  await page.locator('#replace').click();
  await page.getByRole('textbox', { name: '查找', exact: true }).fill('hello');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 7');
  const state = await page.locator('.vsf-widget').evaluate(async element => {
    (element.querySelector('.vsf-close') as HTMLButtonElement).click();
    await Promise.resolve();
    const animation = element.getAnimations().find(animation => (animation as CSSAnimation).animationName === 'vsf-hide')!;
    animation.pause(); animation.currentTime = 100;
    return {
      duration: animation.effect!.getTiming().duration,
      y: new DOMMatrixReadOnly(getComputedStyle(element).transform).m42,
      height: element.getBoundingClientRect().height,
      inert: (element as HTMLElement).inert,
      clipped: getComputedStyle(element.parentElement!).overflow,
      lines: document.querySelectorAll('.vsf-current-line').length,
      inputs: document.querySelectorAll('.vsf-multi-input').length,
    };
  });
  expect(state.duration).toBe(200);
  expect(state.y).toBeCloseTo(-(state.height + 10) / 2, 0);
  expect(state.inert).toBe(true); expect(state.clipped).toBe('hidden');
  expect(state.lines).toBe(0); expect(state.inputs).toBe(0);
  // 即使动画被暂停或浏览器没有触发 animationend，也应回收外壳。
  await expect(page.locator('.vsf-widget-viewport')).toHaveCount(0);
});

test('收起过程中重新打开没有重影，减少动态效果时立即关闭', async ({ page }) => {
  await page.locator('#replace').click();
  const old = await page.locator('.vsf-widget').elementHandle();
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+f');
  await expect(page.locator('.vsf-widget')).toHaveCount(1);
  expect(await old!.evaluate(element => element.isConnected)).toBe(false);
  await expect(page.locator('.vsf-closing')).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.vsf-widget')).toHaveCSS('animation-name', 'none');
  await page.keyboard.press('Escape');
  expect(await page.locator('.vsf-widget-viewport').count()).toBe(0);
});

test.describe('外观对照截图', () => {
  test.use({ deviceScaleFactor: 1.5 });
  test('输出与用户参考图比例一致的深浅主题截图', async ({ page }) => {
    await page.locator('#replace').click();
    const find = page.getByRole('textbox', { name: '查找', exact: true }); await find.fill('vsf');
    await expect(page.locator('.vsf-count')).toHaveText('无结果');
    await find.press('Shift+Tab'); await expect(page.locator('.vsf-expand')).toBeFocused();
    await page.locator('.vsf-sash').hover(); await expect.poll(() => sashColor(page.locator('.vsf-sash'))).toBe('rgb(0, 120, 212)');
    const rect = (await page.locator('.vsf-widget').boundingBox())!;
    const clip = { x: rect.x - 9, y: rect.y - 8, width: 438, height: rect.height + 20 };
    await page.screenshot({ path: 'artifacts/widget-alignment-dark-150.png', clip });
    await page.locator('#theme').selectOption('light');
    await find.focus(); await find.press('Shift+Tab'); await page.locator('.vsf-sash').hover();
    await expect.poll(() => sashColor(page.locator('.vsf-sash'))).toBe('rgb(0, 95, 184)');
    await page.screenshot({ path: 'artifacts/widget-alignment-light-150.png', clip });
  });
});
