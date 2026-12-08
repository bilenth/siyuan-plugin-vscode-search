import { search } from './search';
self.onmessage = (event: MessageEvent) => {
  const { text, query, options, scopes } = event.data;
  self.postMessage(search(text, query, options, scopes));
};
