import type { PersistedState } from './types';

// 思源设置和本地演示共用同一组控件，便于验证设置切换与保存行为。
export function createPositionSettings(state: PersistedState, changed: () => void) {
  const mode = document.createElement('select'); mode.className = 'b3-select'; mode.setAttribute('aria-label', '悬浮框位置');
  for (const [value, label] of [['fixed', '固定在右上角'], ['free', '自由拖动']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = label; mode.append(option);
  }
  mode.value = state.settings.positionMode;
  const remember = document.createElement('input'); remember.type = 'checkbox'; remember.className = 'b3-switch';
  remember.setAttribute('aria-label', '记住上次位置'); remember.checked = state.settings.rememberPosition;
  remember.disabled = state.settings.positionMode !== 'free';
  mode.onchange = () => {
    state.settings.positionMode = mode.value === 'free' ? 'free' : 'fixed';
    remember.disabled = state.settings.positionMode !== 'free'; changed();
  };
  remember.onchange = () => {
    state.settings.rememberPosition = remember.checked;
    if (!remember.checked) delete state.position;
    changed();
  };
  return [
    { title: '悬浮框位置', description: '默认拖动悬浮框空白处即可移动，也可固定在当前编辑器右上角。', actionElement: mode },
    { title: '记住上次位置', description: '默认开启，仅自由拖动时生效。关闭后每次打开从右上角开始。', actionElement: remember },
  ];
}
