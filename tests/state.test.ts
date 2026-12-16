import { describe, expect, it } from 'vitest';
import { restoreState, storedState } from '../src/state';

describe('悬浮框位置设置兼容与保存', () => {
  it('首次启用或缺少位置设置时，默认自由拖动并记住位置', () => {
    expect(restoreState(null).settings).toMatchObject({ positionMode: 'free', rememberPosition: true });
    const state = restoreState({ settings: { theme: 'light' }, query: '原查询' });
    expect(state.settings).toMatchObject({ positionMode: 'free', rememberPosition: true });
    expect(state.settings.theme).toBe('light'); expect(state.query).toBe('原查询');
  });
  it('升级时保留已保存的固定模式和关闭记忆的选择', () => {
    const settings = { positionMode: 'fixed', rememberPosition: false };
    expect(restoreState({ settings }).settings).toMatchObject(settings);
  });
  it('仅开启记忆时保存并恢复位置，回到固定模式不丢失已记住的位置', () => {
    const state = restoreState({ settings: { positionMode: 'free', rememberPosition: true }, position: { x: 123.5, y: 250 } });
    state.settings.positionMode = 'fixed';
    expect(restoreState(storedState(state)).position).toEqual({ x: 123.5, y: 250 });
    state.settings.rememberPosition = false;
    expect(storedState(state).position).toBeUndefined();
    expect(restoreState({ settings: { rememberPosition: false }, position: { x: 1, y: 2 } }).position).toBeUndefined();
  });
  it('损坏的坐标与未知模式不能破坏布局', () => {
    for (const position of [null, {}, { x: NaN, y: 1 }, { x: 2, y: Infinity }, { x: '20', y: 30 }]) {
      const state = restoreState({ settings: { positionMode: 'unknown', rememberPosition: true }, position });
      expect(state.settings.positionMode).toBe('free'); expect(state.position).toBeUndefined();
    }
    expect(restoreState({ settings: { rememberPosition: true }, position: { x: -20, y: -5 } }).position).toEqual({ x: 0, y: 0 });
  });
});
