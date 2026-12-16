import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vsf-demo', JSON.stringify({ settings: { seed: 'never' } })));
});

test('思源内联加载样式时所有按钮图标仍可用', async ({ page }) => {
  await page.goto('/');
  const css = await readFile('dist/index.css', 'utf8');
  await page.evaluate(css => {
    document.querySelector('link[href="/index.css"]')!.remove();
    // 思源将插件 CSS 放进 style；相对字体路径会相对于应用页面解析。
    const base = document.createElement('base'); base.href = '/stage/build/desktop/'; document.head.prepend(base);
    const style = document.createElement('style'); style.textContent = css; document.head.append(style);
  }, css);
  await page.locator('#replace').click();
  const font = await page.evaluate(async () => {
    try { return (await document.fonts.load('16px vsf-codicon')).map(face => face.status); }
    catch { return ['error']; }
  });
  expect(font).toEqual(['loaded']);
  await expect(page.locator('.vsf-expand svg path')).toBeVisible();
  const icons = await page.locator('.vsf-button.codicon').evaluateAll(buttons => buttons.map(button => {
    const style = getComputedStyle(button, '::before');
    return { content: style.content, family: style.fontFamily };
  }));
  expect(icons).toHaveLength(10);
  for (const icon of icons) {
    expect(icon.content).toMatch(/[\ue000-\uf8ff]/u);
    expect(icon.family).toContain('vsf-codicon');
  }
});

test('当前行背景随匹配切换，深浅主题保持低对比且关闭后清理', async ({ page }) => {
  await page.goto('/');
  const field = page.locator('[data-node-id="p1"] [contenteditable]');
  await field.evaluate(element => { element.innerHTML = '目标与<strong>加粗</strong>一起<br>第二行目标<br>第三行没有匹配'; });
  const original = await page.locator('.protyle-wysiwyg').innerHTML();
  await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('目标'); await expect(page.locator('.vsf-count')).toHaveText('1 / 2');
  const line = page.locator('.vsf-current-line');
  await expect(line).toHaveCount(1);
  const first = (await line.boundingBox())!, fieldBox = (await field.boundingBox())!;
  expect(first.width).toBeCloseTo(fieldBox.width, 0);
  expect(first.height).toBeLessThan(fieldBox.height / 2);
  expect(Math.abs(first.y - fieldBox.y)).toBeLessThan(1);
  await expect(line).toHaveCSS('pointer-events', 'none');
  expect(Number(await line.evaluate(element => getComputedStyle(element).opacity))).toBeLessThanOrEqual(.06);
  await find.press('Enter'); await expect(page.locator('.vsf-count')).toHaveText('2 / 2');
  await expect.poll(async () => (await line.boundingBox())!.y).toBeGreaterThan(first.y + 15);
  const second = (await line.boundingBox())!;
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[contenteditable]')?.getAttribute('contenteditable'), { x: second.x + 5, y: second.y + second.height / 2 });
  expect(hit).toBe('true');
  await page.locator('#theme').selectOption('light');
  await expect(line).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  expect(Number(await line.evaluate(element => getComputedStyle(element).opacity))).toBeLessThanOrEqual(.04);
  expect(await page.locator('.protyle-wysiwyg').innerHTML()).toBe(original);
  await find.focus(); await find.press('Escape'); await expect(line).toHaveCount(0);
  await page.locator('#find').click(); await find.fill('没有这个搜索结果');
  await expect(page.locator('.vsf-count')).toHaveText('无结果'); await expect(line).toHaveCount(0);
});

test('跨格式和多行匹配逐行绘制，软换行在缩放窗口后重新定位', async ({ page }) => {
  await page.goto('/');
  const field = page.locator('[data-node-id="p1"] [contenteditable]');
  await field.evaluate(element => { element.innerHTML = '命中<strong>跨格式</strong>和链接<br>末行命中<br>无需高亮'; });
  await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('命中跨格式和链接\n末行命中');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const lines = page.locator('.vsf-current-line'); await expect(lines).toHaveCount(2);
  const fieldBox = (await field.boundingBox())!;
  const boxes = await lines.evaluateAll(elements => elements.map(element => element.getBoundingClientRect().toJSON()));
  expect(boxes[0].bottom).toBeCloseTo(boxes[1].top, 0);
  expect(boxes[1].bottom).toBeLessThan(fieldBox.y + fieldBox.height - 10);
  await field.evaluate(element => { element.textContent = '前文'.repeat(80) + '唯一目标' + '后文'.repeat(80); });
  await find.fill('唯一目标'); await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const aligned = async () => field.evaluate(element => {
    const range = document.createRange(); range.setStart(element.firstChild!, 160); range.setEnd(element.firstChild!, 164);
    const rects = Array.from(range.getClientRects()), lines = Array.from(document.querySelectorAll('.vsf-current-line'), line => line.getBoundingClientRect());
    return lines.length === rects.length && rects.every(rect => lines.some(line => Math.abs(line.top + line.height / 2 - rect.top - rect.height / 2) < 1 && Math.abs(line.width - element.getBoundingClientRect().width) < 1));
  });
  await expect.poll(aligned).toBe(true);
  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(aligned).toBe(true);
  expect((await lines.first().boundingBox())!.height).toBeLessThan((await field.boundingBox())!.height / 2);
});

test('表格当前行限定在单元格内，滚动时裁剪并清除不可见背景', async ({ page }) => {
  await page.goto('/');
  await page.locator('.document').evaluate(element => { (element as HTMLElement).style.paddingBottom = '1000px'; });
  await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true }); await find.fill('待处理');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const lines = page.locator('.vsf-current-line'); await expect(lines).toHaveCount(1);
  const cell = page.getByRole('cell', { name: '待处理', exact: true });
  // 滚动定位会重建高亮节点，在同一帧读取单元格和高亮的位置。
  await expect(async () => {
    const boxes = await cell.evaluate(element => ({
      cell: element.getBoundingClientRect().toJSON(),
      line: document.querySelector('.vsf-current-line')?.getBoundingClientRect().toJSON(),
    }));
    expect(boxes.line).toBeDefined();
    expect(Math.abs(boxes.line.x - boxes.cell.x)).toBeLessThan(1);
    expect(boxes.line.width).toBeCloseTo(boxes.cell.width, 0);
  }).toPass({ timeout: 5000 });
  const scroll = page.locator('.protyle-content');
  const initial = await scroll.evaluate(element => element.scrollTop);
  await scroll.evaluate(element => {
    const cell = element.querySelector('tbody tr td:nth-child(2)')!;
    element.scrollTop += cell.getBoundingClientRect().top - element.getBoundingClientRect().top + 16;
  });
  await expect.poll(async () => (await lines.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual((await scroll.boundingBox())!.y);
  await scroll.evaluate(element => { element.scrollTop = element.scrollHeight; }); await expect(lines).toHaveCount(0);
  await scroll.evaluate((element, top) => { element.scrollTop = top; }, initial); await expect(lines).toHaveCount(1);
  await find.fill('hello\t待处理'); await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  await expect(lines).toHaveCount(2);
});

test('代码块中的正则零宽匹配也有当前行背景', async ({ page }) => {
  await page.goto('/'); await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('(?=item_02)'); await find.press('Alt+r'); await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const line = page.locator('.vsf-current-line'); await expect(line).toHaveCount(1);
  const code = page.locator('.hljs'); const codeBox = (await code.boundingBox())!, lineBox = (await line.boundingBox())!;
  expect(lineBox.width).toBeCloseTo(codeBox.width, 0);
  expect(lineBox.height).toBeLessThan(codeBox.height / 2);
  expect(lineBox.y).toBeGreaterThan(codeBox.y + 15);
  expect(lineBox.y + lineBox.height).toBeLessThan(codeBox.y + codeBox.height - 15);
});
