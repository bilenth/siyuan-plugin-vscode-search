import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { ICommand } from 'siyuan';
import manifest from '../../plugin.json' with { type: 'json' };

type Binding = { default: string; custom: string };
type Workspace = ReturnType<typeof createWorkspace>;
declare global { interface Window { workspace: Workspace } }

// 加载插件真实入口，宿主只模拟思源的命令注册、文档事件和块读写。
function createWorkspace({ source, name, keys }: { source: string; name: string; keys: Record<string, Binding> }) {
  const events = new EventTarget();
  const docs = new Map<string, HTMLElement>();
  const writes: string[] = [];
  const reads: string[] = [];
  let resume: (() => void) | undefined;
  let pending: Promise<void> | undefined;
  let saved: unknown;
  const editors = new Map<string, ReturnType<typeof makeEditor>>();
  function makeEditor(id: string, text: string) {
    const element = document.createElement('section');
    element.className = 'protyle';
    element.innerHTML = '<div class="protyle-wysiwyg"><div data-type="NodeParagraph"><div contenteditable="true"></div></div></div>';
    const content = element.firstElementChild as HTMLElement;
    content.firstElementChild!.setAttribute('data-node-id', id);
    content.querySelector('[contenteditable]')!.textContent = text;
    document.querySelector('main')!.append(element);
    docs.set(id, content);
    return {
      protyle: { block: { rootID: id }, element, wysiwyg: { element: content } },
      focus: () => content.querySelector<HTMLElement>('[contenteditable]')!.focus(),
      transaction(ops: {data: string}[]) { writes.push(id); content.innerHTML = ops[0].data; },
    };
  }
  class Plugin {
    name = name;
    commands: ICommand[] = [];
    eventBus = { on: events.addEventListener.bind(events), off: events.removeEventListener.bind(events) };
    topBar!: () => void;
    addTopBar(item: {callback: () => void}) { this.topBar = item.callback; }
    addIcons() {}
    addCommand(item: ICommand) {
      const entry = keys[item.langKey] ??= { default: '', custom: item.hotkey ?? '' };
      entry.default = item.hotkey ?? '';
      item.customHotkey = entry.custom;
      this.commands.push(item);
    }
    async loadData() { return saved; }
    async saveData() {}
  }
  const api = {
    Plugin, Setting: class { addItem() {} },
    getAllEditor: () => Array.from(editors.values()),
    showMessage(message: string) { throw new Error(message); },
    async fetchSyncPost(path: string, body: {id: string; ids: string[]}) {
      if (path === '/api/block/getBlockDOM') {
        reads.push(body.id);
        const dom = docs.get(body.id)!.innerHTML;
        return { code: 0, data: { dom } };
      }
      if (path === '/api/block/getBlockDOMs') {
        await pending;
        return { code: 0, data: Object.fromEntries(body.ids.map(id => [id, docs.get(id)!.innerHTML])) };
      }
      throw new Error('不应调用 ' + path);
    },
  };
  Object.assign(window, { siyuan: { config: { keymap: { plugin: { [name]: keys } } } } });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(() => api, module, module.exports);
  const Entry = module.exports as new () => Plugin & { onload(): Promise<void>; onunload(): Promise<void>; onDataChanged(): Promise<void> };
  let plugin = new Entry();
  function emit(type: string, id: string) {
    events.dispatchEvent(new CustomEvent(type, { detail: { protyle: editors.get(id)!.protyle } }));
  }
  return {
    keys, writes, reads, emit,
    async enable() { await plugin.onload(); },
    async restart() { await plugin.onunload(); plugin = new Entry(); await plugin.onload(); },
    async syncHistory(query: string) { saved = { query, queries: [query] }; await plugin.onDataChanged(); },
    async setPositionMode(positionMode: 'fixed' | 'free') { saved = { settings: { positionMode } }; await plugin.onDataChanged(); },
    toolbar() { plugin.topBar(); },
    command(key: string) { plugin.commands.find(c => c.langKey === key)!.callback!(); },
    open(id: string, text: string, type = 'switch-protyle') {
      for (const editor of editors.values()) editor.protyle.element.classList.add('fn__none');
      const editor = makeEditor(id, text);
      editors.set(id, editor);
      emit(type, id);
    },
    close(id: string) {
      emit('destroy-protyle', id);
      editors.get(id)!.protyle.element.remove();
      editors.delete(id);
    },
    reuse(id: string, next: string, text: string) {
      const editor = editors.get(id)!;
      const content = editor.protyle.wysiwyg.element;
      editor.protyle.block.rootID = next;
      content.firstElementChild!.setAttribute('data-node-id', next);
      content.querySelector('[contenteditable]')!.textContent = text;
      editors.delete(id); editors.set(next, editor); docs.set(next, content);
      emit('switch-protyle', next);
    },
    holdWrite() { pending = new Promise<void>(resolve => { resume = resolve; }); },
    resumeWrite() { resume!(); },
  };
}

async function start(page: Page, keys: Record<string, Binding> = {}, compact = false) {
  if (compact) expect(manifest.frontends).toContain('desktop-window');
  await page.route('**/workspace', route => route.fulfill({ contentType: 'text/html', body:
    '<link rel="stylesheet" href="/index.css"><style>.fn__none{display:none}main{height:600px}</style>' +
    (compact ? '' : '<div id="toolbar" style="height:36px"></div>') + '<main class="layout__center"></main>' }));
  await page.route('**/plugins/*/search-worker.js', route => route.fulfill({ path: 'dist/search-worker.js', contentType: 'text/javascript' }));
  await page.goto('/workspace');
  const handle = await page.evaluateHandle(createWorkspace, { source: await readFile('dist/index.js', 'utf8'), name: manifest.name, keys });
  await page.evaluate(async workspace => { window.workspace = workspace; await workspace.enable(); }, handle);
}

test('空窗口先输入，打开和切换文档后保留输入并只替换当前文档，关闭最后一篇仍保留面板', async ({ page }) => {
  await start(page);
  await page.keyboard.press('Control+h');
  const find = page.locator('.vsf-find-row textarea');
  const replace = page.locator('.vsf-replace-row textarea');
  const count = page.locator('.vsf-count');
  await expect(find).toBeFocused();
  await find.fill('apple');
  await replace.fill('pear');
  await expect(count).toHaveText('无文档');
  await expect(page.locator('[data-action=replaceAll]')).toBeDisabled();
  await expect(page.locator('[data-action=selection]')).toBeDisabled();
  expect(await page.evaluate(() => window.workspace.reads)).toEqual([]);
  await page.evaluate(() => window.workspace.open('a', 'apple', 'loaded-protyle-static'));
  await expect(count).toHaveText('1 / 1');
  await find.fill('pear');
  await page.evaluate(() => window.workspace.open('b', 'pear pear'));
  await expect(count).toHaveText('1 / 2');
  await expect(replace).toHaveValue('pear');
  await expect(page.locator('.vsf-widget')).toHaveCount(1);
  await replace.fill('orange');
  await replace.press('Control+Alt+Enter');
  await expect(page.locator('[data-node-id=b]')).toHaveText('orange orange');
  await expect(count).toHaveText('无结果');
  expect(await page.evaluate(() => window.workspace.writes)).toEqual(['b']);
  await page.evaluate(() => window.workspace.close('b'));
  await expect(count).toHaveText('无文档');
  await expect(find).toHaveValue('pear');
  await expect(replace).toHaveValue('orange');
  await page.evaluate(() => window.workspace.open('c', 'pear'));
  await expect(count).toHaveText('1 / 1');
  await find.press('Escape');
  await expect(page.locator('.vsf-widget')).toHaveCount(0);
  await page.evaluate(() => window.workspace.open('d', 'pear'));
  await expect(page.locator('.vsf-widget')).toHaveCount(0);
});

test('滚到文档末尾编辑正文时不重新查找，也不滚回之前的命中位置', async ({ page }) => {
  await start(page);
  await page.addStyleTag({ content: '.protyle{height:360px;overflow:auto}.protyle-wysiwyg{padding-bottom:60px}' });
  await page.evaluate(() => {
    window.workspace.open('a', 'apple');
    const last = document.querySelector('[data-node-id=a]')!.cloneNode(true) as HTMLElement;
    last.dataset.nodeId = 'end';
    last.style.marginTop = '1500px';
    last.firstElementChild!.textContent = '末尾';
    document.querySelector('.protyle-wysiwyg')!.append(last);
  });
  await page.keyboard.press('Control+f');
  await page.locator('.vsf-find-row textarea').fill('apple');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const editor = page.locator('.protyle');
  const last = page.locator('[data-node-id=end] [contenteditable]');
  await editor.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await last.click();
  const top = await editor.evaluate(element => element.scrollTop);
  expect(top).toBeGreaterThan(1000);
  const reads = await page.evaluate(() => window.workspace.reads.length);
  await page.clock.install();
  await page.clock.fastForward(500);
  expect(await editor.evaluate(element => element.scrollTop)).toBe(top);
  expect(await page.evaluate(() => window.workspace.reads.length)).toBe(reads);
  await page.keyboard.insertText('apple');
  await expect(last).toContainText('apple');
  await page.clock.fastForward(500);
  expect(await page.evaluate(() => window.workspace.reads.length)).toBe(reads);
  expect(await editor.evaluate(element => element.scrollTop)).toBe(top);
  await expect(last).toBeFocused();
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  await page.keyboard.press('F3');
  await expect(page.locator('.vsf-count')).toHaveText('2 / 2');
  await expect(last).toBeInViewport();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe('apple');
});

test('编辑正文后再次查找和全部替换都使用最新内容', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.workspace.open('a', 'apple'));
  await page.keyboard.press('Control+h');
  const field = page.locator('[contenteditable]');
  const count = page.locator('.vsf-count');
  await page.locator('.vsf-find-row textarea').fill('apple');
  await expect(count).toHaveText('1 / 1');
  await field.fill('apple apple');
  await page.keyboard.press('Control+f');
  await expect(count).toHaveText('1 / 2');
  await field.fill('新增 apple apple apple');
  await page.locator('.vsf-replace-row textarea').fill('pear');
  await page.keyboard.press('Control+Alt+Enter');
  await expect(field).toHaveText('新增 pear pear pear');
  await expect(count).toHaveText('无结果');
  expect(await page.evaluate(() => window.workspace.writes)).toEqual(['a']);
});

test('编辑后按选区查找时读取刚输入的词', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.workspace.open('a', 'apple'));
  await page.keyboard.press('Control+f');
  const find = page.locator('.vsf-find-row textarea');
  await find.fill('apple');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  const field = page.locator('[contenteditable]');
  await field.fill('pear pear');
  await field.evaluate(element => window.getSelection()!.setBaseAndExtent(element.firstChild!, 0, element.firstChild!, 4));
  await page.keyboard.press('Control+F3');
  await expect(find).toHaveValue('pear');
  await expect(page.locator('.vsf-count')).toHaveText('2 / 2');
});

test('编辑正文会取消尚未完成的查找，旧结果不能再触发定位', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.workspace.open('a', 'apple'));
  await page.keyboard.press('Control+f');
  const count = page.locator('.vsf-count');
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/plugins/*/search-worker.js', async route => {
    await paused;
    await route.fallback();
  }, { times: 1 });
  const loading = page.waitForRequest('**/plugins/*/search-worker.js');
  await page.locator('.vsf-find-row textarea').fill('apple');
  await loading;
  await expect(count).toHaveText('搜索中…');
  await page.locator('[contenteditable]').fill('apple apple');
  release();
  await expect(count).toHaveText('无结果');
  await page.keyboard.press('Control+f');
  await expect(count).toHaveText('1 / 2');
});

for (const mode of ['fixed', 'free'] as const) {
  test(`切换文档经过空窗口时悬浮框位置稳定（${mode}）`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await start(page);
    await page.addStyleTag({ content: '.protyle{position:absolute;inset:120px 100px 20px 20px}' });
    await page.evaluate(async mode => {
      await window.workspace.setPositionMode(mode);
      window.workspace.open('a', 'apple');
    }, mode);
    await page.keyboard.press('Control+f');
    const widget = page.locator('.vsf-widget');
    const count = page.locator('.vsf-count');
    await page.locator('.vsf-find-row textarea').fill('apple');
    await expect(count).toHaveText('1 / 1');
    const before = (await widget.boundingBox())!;
    expect(before.y).toBe(124);
    await page.evaluate(() => window.workspace.close('a'));
    await expect(count).toHaveText('无文档');
    const gap = await widget.boundingBox();
    await page.evaluate(() => window.workspace.open('b', 'apple apple'));
    await expect(count).toHaveText('1 / 2');
    expect(await widget.boundingBox()).toEqual(before);
    expect(gap).toEqual(before);
    // 新窗格宽度不同时，固定模式跟随当前文档，自由模式仍保持原位。
    await page.locator('.protyle').evaluate(el => el.style.right = '220px');
    await expect.poll(async () => (await widget.boundingBox())!.x).toBe(before.x - (mode === 'fixed' ? 120 : 0));
  });
}

test('旧文档隐藏后立即滚动也不会使固定面板移出视口或变窄', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  await page.evaluate(async () => {
    await window.workspace.setPositionMode('fixed');
    window.workspace.open('a', 'apple');
    document.querySelector<HTMLElement>('.protyle')!.style.cssText = 'position:absolute;inset:90px 80px 0 0';
  });
  await page.keyboard.press('Control+f');
  const widget = page.locator('.vsf-widget');
  const before = await widget.boundingBox();
  const hidden = await widget.evaluate(element => {
    document.querySelector<HTMLElement>('.protyle')!.style.display = 'none';
    window.dispatchEvent(new Event('scroll'));
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  });
  expect(hidden).toEqual(before);
  await expect(page.locator('.vsf-count')).toHaveText('无文档');
  expect(await widget.boundingBox()).toEqual(before);
});

test('同一个编辑器切换文档后立即重算，其他窗口写入历史不会中断当前输入', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.workspace.open('a', 'apple'));
  await page.keyboard.press('Control+f');
  const find = page.locator('.vsf-find-row textarea');
  await find.fill('apple');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  await page.evaluate(() => window.workspace.reuse('a', 'b', 'apple apple apple'));
  await expect(page.locator('.vsf-count')).toHaveText('1 / 3');
  await page.evaluate(() => window.workspace.syncHistory('orange'));
  await expect(find).toHaveValue('apple');
  await expect(find).toBeFocused();
  await find.press('ArrowUp');
  await expect(find).toHaveValue('orange');
  await page.locator('.protyle').evaluate(el => el.style.display = 'none');
  await expect(page.locator('.vsf-count')).toHaveText('无文档');
  await expect(page.locator('.vsf-widget')).toBeInViewport();
});

test('简洁窗口未聚焦正文时也能查找，切换时中止尚未提交的旧文档替换', async ({ page }) => {
  await start(page, {}, true);
  await page.evaluate(() => window.workspace.open('a', 'apple'));
  await page.keyboard.press('Control+f');
  const find = page.locator('.vsf-find-row textarea');
  await expect(find).toBeFocused();
  await find.fill('apple');
  await expect(page.locator('.vsf-count')).toHaveText('1 / 1');
  await find.press('Control+h');
  const replace = page.locator('.vsf-replace-row textarea');
  await replace.fill('pear');
  await page.evaluate(() => window.workspace.holdWrite());
  await replace.press('Enter');
  await expect(find).toHaveJSProperty('readOnly', true);
  await page.evaluate(() => {
    window.workspace.open('b', 'apple apple');
    window.workspace.resumeWrite();
    window.workspace.emit('loaded-protyle-static', 'a');
  });
  await expect(page.locator('.vsf-count')).toHaveText('1 / 2');
  await expect(find).toBeEditable();
  expect(await page.evaluate(() => window.workspace.writes)).toEqual([]);
  await expect(page.locator('[data-node-id=a]')).toHaveText('apple');
  await expect(page.locator('.vsf-message')).toBeHidden();
});

test('首次与重新启用注册默认快捷键，保留改键和用户清空的绑定', async ({ page }) => {
  await start(page);
  expect(await page.evaluate(() => window.workspace.keys)).toMatchObject({
    openFind: { default: '⌘F', custom: '⌘F' }, openReplace: { default: '⌘H', custom: '⌘H' },
  });
  await page.evaluate(async () => {
    window.workspace.keys.openFind.custom = '⇧⌘J';
    window.workspace.keys.openReplace.custom = '';
    await window.workspace.restart();
  });
  expect(await page.evaluate(() => window.workspace.keys)).toMatchObject({
    openFind: { default: '⌘F', custom: '⇧⌘J' }, openReplace: { default: '⌘H', custom: '' },
  });
  await page.keyboard.press('Control+f');
  await page.keyboard.press('Control+h');
  await expect(page.locator('.vsf-widget')).toHaveCount(0);
  await page.evaluate(() => window.workspace.command('openReplace'));
  await expect(page.locator('.vsf-replace-row')).toBeVisible();
});

test('旧版空键位迁移为 macOS 默认键，顶栏和快捷键都能打开空窗口', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }));
  await start(page, { openFind: { default: '', custom: '' }, openReplace: { default: '', custom: '' } });
  await page.evaluate(() => window.workspace.restart());
  expect(await page.evaluate(() => window.workspace.keys)).toMatchObject({
    openFind: { default: '⌘F', custom: '⌘F' }, openReplace: { default: '⌥⌘F', custom: '⌥⌘F' },
  });
  await page.evaluate(() => window.workspace.toolbar());
  await expect(page.locator('.vsf-count')).toHaveText('无文档');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Meta+Alt+f');
  await expect(page.locator('.vsf-replace-row')).toBeVisible();
  await expect(page.locator('.vsf-widget')).toHaveCount(1);
});
