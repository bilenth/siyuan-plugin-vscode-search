import { DEFAULT_OPTIONS, DEFAULT_SETTINGS, type PersistedState } from './types';

export function restoreState(value: unknown): PersistedState {
  const state: PersistedState = { settings: { ...DEFAULT_SETTINGS }, options: { ...DEFAULT_OPTIONS }, queries: [], replacements: [], query: '', replacement: '', width: 419 };
  if (!value || typeof value !== 'object') return state;
  const raw = value as Record<string, unknown>;
  if (raw.settings && typeof raw.settings === 'object') {
    const settings = raw.settings as Record<string, unknown>;
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]) {
      if (typeof DEFAULT_SETTINGS[key] === 'boolean' && typeof settings[key] === 'boolean') Object.assign(state.settings, { [key]: settings[key] });
    }
    for (const [key, allowed] of Object.entries({ theme: ['auto', 'dark', 'light'], positionMode: ['fixed', 'free'], seed: ['always', 'selection', 'never'], autoSelection: ['never', 'always', 'multiline'] })) {
      if (typeof settings[key] === 'string' && allowed.includes(settings[key] as string)) Object.assign(state.settings, { [key]: settings[key] });
    }
  }
  if (raw.options && typeof raw.options === 'object') {
    for (const key of Object.keys(DEFAULT_OPTIONS) as (keyof typeof DEFAULT_OPTIONS)[]) {
      const option = (raw.options as Record<string, unknown>)[key]; if (typeof option === 'boolean') state.options[key] = option;
    }
  }
  const history = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.length <= 10000).slice(0, 100) : [];
  state.queries = state.settings.history ? history(raw.queries) : [];
  state.replacements = state.settings.replaceHistory ? history(raw.replacements) : [];
  state.query = state.settings.history && typeof raw.query === 'string' ? raw.query.slice(0, 10000) : '';
  state.replacement = state.settings.replaceHistory && typeof raw.replacement === 'string' ? raw.replacement.slice(0, 10000) : '';
  if (typeof raw.width === 'number' && Number.isFinite(raw.width)) state.width = Math.max(419, Math.min(3000, raw.width));
  if (state.settings.rememberPosition && raw.position && typeof raw.position === 'object') {
    const { x, y } = raw.position as Record<string, unknown>;
    if (typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y)) state.position = { x: Math.max(0, x), y: Math.max(0, y) };
  }
  return state;
}

export function storedState(state: PersistedState) {
  return { ...state, position: state.settings.rememberPosition ? state.position : undefined,
    query: state.settings.history ? state.query : '', replacement: state.settings.replaceHistory ? state.replacement : '',
    queries: state.settings.history ? state.queries : [], replacements: state.settings.replaceHistory ? state.replacements : [] };
}
