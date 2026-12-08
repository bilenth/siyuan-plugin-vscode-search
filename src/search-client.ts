import type { SearchOptions, SearchResult, Span } from './types';

export class SearchClient {
  private worker?: Worker;
  private cancel?: () => void;
  constructor(private readonly workerUrl: string) {}
  async run(text: string, query: string, options: SearchOptions, scopes?: Span[]): Promise<SearchResult> {
    this.dispose();
    if (!query) return { matches: [] };
    return new Promise(resolve => {
      const finish = (result: SearchResult) => {
        clearTimeout(timer);
        worker.terminate();
        if (this.worker === worker) { this.worker = undefined; this.cancel = undefined; }
        resolve(result);
      };
      const worker = new Worker(this.workerUrl);
      this.worker = worker;
      const timer = setTimeout(() => finish({ matches: [], error: '搜索耗时过长，已停止。请简化正则表达式或缩小范围。' }), 2000);
      this.cancel = () => finish({ matches: [] });
      worker.onmessage = event => finish(event.data);
      worker.onerror = () => finish({ matches: [], error: '搜索线程无法启动，请检查插件安装是否完整。' });
      worker.postMessage({ text, query, options, scopes });
    });
  }
  dispose() { this.cancel?.(); this.worker?.terminate(); this.worker = undefined; this.cancel = undefined; }
}
