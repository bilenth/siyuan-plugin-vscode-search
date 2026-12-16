import { expect, test, type Locator } from '@playwright/test';

const sashColor = (sash: Locator) => sash.evaluate(element => getComputedStyle(element, '::before').backgroundColor);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vsf-demo', JSON.stringify({ settings: { seed: 'never', positionMode: 'fixed' } })));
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
    const sash = element.querySelector('.vsf-sash')!;
    const visibleSashRight = box('.vsf-sash').x + parseFloat(getComputedStyle(sash, '::before').width);
    return { width: origin.width, height: origin.height, visibleSashRight, find: box('.vsf-find-row .vsf-field'), replace: box('.vsf-replace-row .vsf-field'), toggle: box('.vsf-expand'), close: box('.vsf-close') };
  });
  // 参考图约为 150% 比例，以下坐标还原到 CSS px；允许亚像素舍入。
  expect(geometry.width).toBe(419); expect(geometry.height).toBe(62);
  expect(geometry.find).toEqual({ x: 27, y: 4, width: 216, height: 25 });
  expect(geometry.replace).toEqual({ x: 27, y: 32, width: 216, height: 25 });
  expect(geometry.toggle.x + geometry.toggle.width / 2).toBe((geometry.visibleSashRight + geometry.find.x) / 2);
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
  await expect(page.locator('.vsf-expand')).toHaveCSS('position', 'static');
});

test('拖动栏和按钮宽度变化时，图标容器保持居中，箭头的视觉偏移随展开旋转', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('#find').click();
  const toggle = page.locator('.vsf-expand');
  await page.addStyleTag({ content: '.vsf-widget{--vsf-sash-width:5px;grid-template-columns:29px minmax(0,1fr)}.vsf-widget .vsf-expand{width:20px}' });
  for (const mode of ['fixed', 'free']) {
    await page.getByRole('combobox', { name: '悬浮框位置' }).selectOption(mode);
    for (const expanded of [false, true]) {
      await expect(toggle).toHaveAttribute('aria-expanded', String(expanded));
      const offsets = await toggle.evaluate(button => {
        const sash = document.querySelector('.vsf-sash')!;
        const left = sash.getBoundingClientRect().left + parseFloat(getComputedStyle(sash, '::before').width);
        const right = document.querySelector('.vsf-field')!.getBoundingClientRect().left;
        const box = button.getBoundingClientRect();
        const icon = button.querySelector('svg')!.getBoundingClientRect();
        const arrow = button.querySelector('path')!.getBoundingClientRect();
        const centerX = (left + right) / 2, centerY = (box.top + box.bottom) / 2;
        return {
          buttonX: (box.left + box.right) / 2 - centerX,
          iconX: (icon.left + icon.right) / 2 - centerX,
          iconY: (icon.top + icon.bottom) / 2 - centerY,
          arrowX: (arrow.left + arrow.right) / 2 - centerX,
          arrowY: (arrow.top + arrow.bottom) / 2 - centerY,
        };
      });
      expect(offsets.buttonX).toBeCloseTo(0, 1);
      expect(offsets.iconX).toBeCloseTo(0, 1);
      expect(offsets.iconY).toBeCloseTo(0, 1);
      // 图形沿箭头方向偏移 1.25 像素，展开后由向右变为向下。
      expect(offsets.arrowX).toBeCloseTo(expanded ? 0 : 1.25, 1);
      expect(offsets.arrowY).toBeCloseTo(expanded ? 1.25 : 0, 1);
      await toggle.click();
    }
  }
});

for (const { theme, label, normal, focused } of [
  { theme: 'light', label: '浅色', normal: 'rgb(206, 206, 206)', focused: 'rgb(144, 144, 144)' },
  { theme: 'dark', label: '深色', normal: 'rgb(60, 60, 60)', focused: 'rgb(128, 128, 128)' },
]) {
  test(`${label}主题下查找、替换和匹配序号共用灰色焦点边框`, async ({ page }) => {
    await page.locator('#theme').selectOption(theme);
    await page.locator('#replace').click();
    const find = page.locator('.vsf-find-row .vsf-field');
    const replace = page.locator('.vsf-replace-row .vsf-field');
    const number = page.locator('.vsf-match-number');
    await find.locator('textarea').fill('hello');
    await expect(find).toHaveCSS('border-color', focused);
    await expect(replace).toHaveCSS('border-color', normal);
    await replace.locator('textarea').focus();
    await expect(find).toHaveCSS('border-color', normal);
    await expect(replace).toHaveCSS('border-color', focused);
    await page.locator('.vsf-count').click();
    await expect(replace).toHaveCSS('border-color', normal);
    await expect(number).toHaveCSS('border-color', focused);
    await number.fill('0');
    await number.press('Enter');
    await expect(number).toHaveCSS('border-color', 'rgb(248, 81, 73)');
    await number.fill('1');
    await expect(number).toHaveCSS('border-color', focused);
  });
}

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
