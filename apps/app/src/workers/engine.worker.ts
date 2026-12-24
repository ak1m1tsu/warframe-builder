import {
  handleWorkerRequest,
  type EngineWorkerRequest,
} from '@wf-builder/engine';

self.onmessage = (event: MessageEvent<EngineWorkerRequest>) => {
  const response = handleWorkerRequest(event.data);
  self.postMessage(response);
};
