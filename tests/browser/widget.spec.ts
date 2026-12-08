import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.goto('/'); });

test('打开、焦点导航、选项及关闭', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.keyboard.press('Control+f');
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await expect(find).toBeFocused(); await find.fill('hello');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 7');
  expect((await page.locator('.vsf-widget').boundingBox())!.width).toBe(419);
  await find.press('Enter'); await expect(page.locator('.vsf-count')).toHaveText('2 / 7');
  await find.press('Shift+Enter'); await expect(page.locator('.vsf-count')).toHaveText('1 / 7');
  await find.press('Alt+c'); await expect(page.locator('.vsf-count')).toContainText('/ 4');
  await find.press('Alt+w'); await expect(page.locator('.vsf-count')).toContainText('/ 2');
  await find.press('Control+h');
  await expect(page.getByRole('textbox', { name: '替换', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab'); await expect(find).toBeFocused();
  await find.press('Escape'); await expect(page.locator('.vsf-widget')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('正则捕获组全部替换后一次撤销及重做', async ({ page }) => {
  await page.locator('#replace').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('item_(\\d+)'); await find.press('Alt+r');
  await expect(page.locator('.vsf-count')).toContainText('/ 2');
  await page.getByRole('textbox', { name: '替换', exact: true }).fill('field_$1');
  await page.keyboard.press('Control+Alt+Enter');
  await expect(page.locator('[data-node-id="code1"]')).toContainText('field_01');
  await expect(page.locator('[data-node-id="code1"]')).toContainText('field_02');
  await page.locator('[data-node-id="p1"] [contenteditable]').click(); await page.keyboard.press('Control+z');
  await expect(page.locator('[data-node-id="code1"]')).toContainText('item_01');
  await expect(page.locator('[data-node-id="code1"]')).toContainText('item_02');
  await page.keyboard.press('Control+y'); await expect(page.locator('[data-node-id="code1"]')).toContainText('field_01');
});

test('多行输入和跨行替换保留段落', async ({ page }) => {
  await page.keyboard.press('Control+h');
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('第一行'); await find.press('End'); await find.press('Control+Enter'); await find.pressSequentially('第二行');
  await expect(find).toHaveValue('第一行\n第二行'); await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const replace = page.getByRole('textbox', { name: '替换', exact: true });
  await replace.fill('新第一行\n新第二行'); await replace.press('Enter');
  await expect(page.locator('[data-node-id="p3"]')).toContainText('新第一行');
  await expect(page.locator('[data-node-id="p3"]')).toContainText('新第二行');
});

test('选区内全部替换不影响其他段落', async ({ page }) => {
  await page.locator('[data-node-id="p3"] [contenteditable]').evaluate(element => {
    const range = document.createRange(); range.setStart(element.firstChild!, 0); range.setEnd(element.firstChild!, 17);
    (element as HTMLElement).focus(); window.getSelection()!.removeAllRanges(); window.getSelection()!.addRange(range);
  });
  await page.keyboard.press('Control+h');
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('apple'); await find.press('Alt+l'); await expect(page.locator('.vsf-count')).toContainText('/ 3');
  const replace = page.getByRole('textbox', { name: '替换', exact: true }); await replace.fill('banana'); await replace.press('Control+Alt+Enter');
  await expect(page.locator('[data-node-id="p3"]')).toContainText('banana banana banana');
  await expect(page.locator('[data-node-id="p4"]')).toContainText('apple');
  await find.fill('banana'); await expect(page.locator('.vsf-count')).toContainText('/ 3');
});

test('无效正则提示且跨块替换不会部分提交', async ({ page }) => {
  await page.locator('#replace').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('['); await find.press('Alt+r');
  await expect(page.locator('.vsf-message')).toContainText('正则表达式无效');
  await find.press('Alt+r'); await find.fill('hello'); await find.press('Alt+r');
  await find.fill('Hello hello HELLO[\\s\\S]*?格式与选区');
  await expect(page.locator('.vsf-count')).toContainText('/ 1');
  await page.getByRole('textbox', { name: '替换', exact: true }).fill('替换');
  await page.keyboard.press('Control+Alt+Enter'); await expect(page.locator('.vsf-message')).toContainText('跨越多个块');
  await expect(page.locator('[data-node-id="p1"]')).toContainText('Hello hello HELLO');
});

test('查询历史保留当前草稿，并且多选输入同步修改所有命中', async ({ page }) => {
  await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('hello'); await expect(page.locator('.vsf-count')).toContainText('/ 7'); await find.press('Enter');
  await find.fill('apple'); await expect(page.locator('.vsf-count')).toContainText('/ 4'); await find.press('Enter');
  await find.fill('草稿'); await find.press('ArrowUp'); await expect(find).toHaveValue('apple');
  await find.press('ArrowDown'); await expect(find).toHaveValue('草稿');
  await find.fill('apple'); await expect(page.locator('.vsf-count')).toContainText('/ 4'); await find.press('Alt+Enter');
  await expect(page.getByRole('textbox', { name: '多选编辑' })).toBeFocused();
  await page.keyboard.type('pear');
  await expect(page.locator('[data-node-id="p3"]')).toContainText('pear pear pear');
  await expect(page.locator('[data-node-id="p4"]')).toContainText('pear');
});

test('界面深浅主题、调宽和屏幕截图', async ({ page }) => {
  await page.locator('#replace').click();
  await page.getByRole('textbox', { name: '查找', exact: true }).fill('hello');
  await expect(page.locator('.vsf-count')).toContainText('/ 7');
  await page.screenshot({ path: 'artifacts/preview-dark.png' });
  await page.locator('#theme').selectOption('light'); await page.screenshot({ path: 'artifacts/preview-light.png' });
  await page.locator('.vsf-sash').dblclick(); expect((await page.locator('.vsf-widget').boundingBox())!.width).toBeGreaterThan(419);
  await page.locator('.vsf-sash').dblclick(); expect((await page.locator('.vsf-widget').boundingBox())!.width).toBe(419);
});

test('刚输入查询即可按 Enter 导航，未接管 Ctrl+Shift+F', async ({ page }) => {
  await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('apple'); await find.press('Enter');
  await expect(page.locator('.vsf-count')).toHaveText('2 / 4');
  const untouched = await find.evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })));
  expect(untouched).toBe(true);
});

test('macOS 键位区分 Command 全部替换与 Control 换行', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }));
  await page.reload(); await page.keyboard.press('Meta+Alt+f');
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('apple'); await expect(page.locator('.vsf-count')).toContainText('/ 4');
  await find.press('Meta+Alt+c'); await expect(page.getByRole('button', { name: '区分大小写', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const replace = page.getByRole('textbox', { name: '替换', exact: true });
  await replace.fill('pear'); await replace.press('Meta+Enter');
  await expect(page.locator('[data-node-id="p3"]')).toContainText('pear pear pear');
  await find.fill('第一行'); await find.press('End'); await find.press('Control+Enter');
  await expect(find).toHaveValue('第一行\n');
});

test('复杂正则在 Worker 超时，界面仍可继续搜索', async ({ page }) => {
  await page.locator('[data-node-id="p1"] [contenteditable]').evaluate(element => { element.textContent = 'a'.repeat(30000) + '!'; });
  await page.locator('#find').click();
  const find = page.getByRole('textbox', { name: '查找', exact: true });
  await find.fill('(a+)+$'); await find.press('Alt+r');
  await expect(page.locator('.vsf-message')).toContainText('搜索耗时过长');
  await find.fill('apple'); await expect(page.locator('.vsf-count')).toContainText('/ 4');
  await expect(page.locator('.vsf-message')).toBeHidden();
});
