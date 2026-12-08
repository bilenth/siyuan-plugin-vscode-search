import { FindController } from '../src/controller';
import { prepareEdits, snapshotFromElement } from '../src/document';
import { restoreState, storedState } from '../src/state';
import type { DocumentSnapshot, EditorHost, TextEdit } from '../src/types';
import { isMac } from '../src/widget';
import { createPositionSettings } from '../src/position-settings';

const element = document.querySelector<HTMLElement>('.protyle')!;
const content = document.querySelector<HTMLElement>('.protyle-wysiwyg')!;
const fixture = `
<div data-node-id="p1" data-type="NodeParagraph"><div contenteditable="true">Hello hello HELLO. hello_world is not a whole-word match.</div></div>
<div data-node-id="h1" data-type="NodeHeading"><div contenteditable="true">格式与选区</div></div>
<div data-node-id="p2" data-type="NodeParagraph"><div contenteditable="true">跨<strong>格式</strong>搜索，保留原有样式。阅读 <a href="#">链接内容</a>，以及 <span data-type="block-ref" contenteditable="false">只读引用</span>。</div></div>
<div data-node-id="p3" data-type="NodeParagraph"><div contenteditable="true">apple apple apple<br>第一行<br>第二行</div></div>
<div data-node-id="h2" data-type="NodeHeading"><div contenteditable="true">正则与代码</div></div>
<div data-node-id="code1" data-type="NodeCodeBlock"><div class="hljs" contenteditable="true">const item_01 = "Hello";\nconst item_02 = "World";\nconst literal = "&lt;b&gt;安全文本&lt;/b&gt;";</div></div>
<div data-node-id="table1" data-type="NodeTable"><table><thead><tr><th contenteditable="true">名称</th><th contenteditable="true">状态</th></tr></thead><tbody><tr><td contenteditable="true">hello</td><td contenteditable="true">待处理</td></tr><tr><td contenteditable="true">world</td><td contenteditable="true">已完成</td></tr></tbody></table></div>
<div data-node-id="p4" data-type="NodeParagraph"><div contenteditable="true">选择这段文字，再按 Alt+L，仅在选区内查找。apple 在其他段落也存在。</div></div>
${Array.from({ length: 12 }, (_, i) => `<div data-node-id="long${i}" data-type="NodeParagraph"><div contenteditable="true">滚动测试第 ${i + 1} 段：全文搜索包含当前视口以外的内容。</div></div>`).join('')}
<div data-node-id="last" data-type="NodeParagraph"><div contenteditable="true">文档末尾的 hello。</div></div>`;

class DemoHost implements EditorHost {
  rootId = 'preview'; element = element; content = content; readonly = false;
  private undoStack: string[] = []; private redoStack: string[] = [];
  async snapshot() { return snapshotFromElement(this.rootId, this.content.cloneNode(true) as HTMLElement); }
  async apply(snapshot: DocumentSnapshot, edits: TextEdit[]) {
    const updates = prepareEdits(snapshot, edits);
    for (const update of updates) {
      const current = snapshotFromElement(this.rootId, this.content).blocks.find(block => block.id === update.id);
      if (current?.text !== update.beforeText) throw new Error('文档已发生变化，请重新搜索。');
    }
    this.undoStack.push(this.content.innerHTML); this.redoStack = [];
    for (const update of updates) this.content.querySelector(`[data-node-id="${update.id}"]`)!.outerHTML = update.after;
  }
  async reveal(id: string) { this.content.querySelector(`[data-node-id="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'instant' }); }
  focus() { this.content.querySelector<HTMLElement>('[contenteditable=true]')?.focus({ preventScroll: true }); }
  onChange(listener: () => void) {
    const observer = new MutationObserver(listener); observer.observe(this.content, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }
  undo() { const value = this.undoStack.pop(); if (value !== undefined) { this.redoStack.push(this.content.innerHTML); this.content.innerHTML = value; this.focus(); } }
  redo() { const value = this.redoStack.pop(); if (value !== undefined) { this.undoStack.push(this.content.innerHTML); this.content.innerHTML = value; this.focus(); } }
}
content.innerHTML = fixture;
const host = new DemoHost();
let state = restoreState(JSON.parse(localStorage.getItem('vsf-demo') ?? 'null'));
let controller: FindController | undefined;
const save = () => localStorage.setItem('vsf-demo', JSON.stringify(storedState(state)));
function renderPositionSettings() {
  const container = document.querySelector('#position-settings')!; container.replaceChildren();
  for (const item of createPositionSettings(state, () => { controller?.view.setPositionSettings(state.settings, state.position); save(); })) {
    const label = document.createElement('label'); label.textContent = item.title; label.title = item.description;
    label.append(item.actionElement); container.append(label);
  }
}
renderPositionSettings();
async function open(replace = false, focus = true) {
  if (controller) { controller.refocus(replace); return controller; }
  controller = new FindController(host, state, '/search-worker.js', save, () => { controller = undefined; });
  await controller.open(replace, true, focus); return controller;
}
document.querySelector('#find')!.addEventListener('click', () => { void open(); });
document.querySelector('#replace')!.addEventListener('click', () => { void open(true); });
document.querySelector('#theme')!.addEventListener('change', event => { document.documentElement.dataset.themeMode = (event.target as HTMLSelectElement).value; });
document.querySelector('#reset')!.addEventListener('click', () => {
  controller?.destroy(); controller = undefined; state = restoreState(null); save(); renderPositionSettings(); content.innerHTML = fixture; host.focus();
});
window.addEventListener('keydown', event => {
  if (controller?.handleKey(event)) return;
  if (!(event.target instanceof Node) || !content.contains(event.target) || event.isComposing) return;
  const mod = isMac() ? event.metaKey : event.ctrlKey;
  const key = event.key.toLowerCase();
  const find = mod && key === 'f' && !event.shiftKey && !event.altKey;
  const replace = mod && !event.shiftKey && (isMac() ? event.altKey && key === 'f' : key === 'h' && !event.altKey);
  if (find || replace) { event.preventDefault(); event.stopImmediatePropagation(); void open(replace); }
  else if (mod && ['z', 'y'].includes(key)) {
    event.preventDefault(); event.stopImmediatePropagation(); if (key === 'y' || event.shiftKey) host.redo(); else host.undo();
  } else if (key === 'f3' || (mod && (key === 'd' || key === 'f2' || (key === 'l' && event.shiftKey)))) {
    event.preventDefault(); event.stopImmediatePropagation(); void open(false, false).then(value => value.handleKey(event));
  }
}, true);
host.focus();
