// npm 的 siyuan 包仅提供类型，运行时由宿主注入；测试在此边界替换宿主传输。
export function fetchSyncPost(): never { throw new Error('测试未设置思源接口响应。'); }
export function getAllEditor() { return []; }
