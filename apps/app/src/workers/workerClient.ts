import {
  handleWorkerRequest,
  type EngineWorkerRequest,
  type EngineWorkerResponse,
} from '@wf-builder/engine';

interface PendingRequest {
  resolve: (response: EngineWorkerResponse) => void;
  reject: (reason?: unknown) => void;
}

class EngineWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending = new Map<string, PendingRequest>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') {
      return null;
    }
    if (!this.worker) {
      try {
        this.worker = new Worker(
          new URL('./engine.worker.ts', import.meta.url),
          { type: 'module' },
        );
        this.worker.onmessage = (event: MessageEvent<EngineWorkerResponse>) => {
          const response = event.data;
          const entry = this.pending.get(response.id);
          if (!entry) return;
          this.pending.delete(response.id);
          entry.resolve(response);
        };
        this.worker.onerror = (err) => {
          const error =
            err instanceof ErrorEvent ? err.error ?? new Error(err.message) : err;
          for (const [, entry] of this.pending) {
            entry.reject(error);
          }
          this.pending.clear();
          this.worker?.terminate();
          this.worker = null;
        };
      } catch {
        this.worker = null;
        return null;
      }
    }
    return this.worker;
  }

  public send(
    request: Omit<EngineWorkerRequest, 'id'>,
  ): Promise<EngineWorkerResponse> {
    const id = `req-${this.nextId++}`;
    const fullRequest = { ...request, id } as EngineWorkerRequest;
    const worker = this.ensureWorker();

    if (!worker) {
      // Automatic direct fallback when Worker is unavailable (e.g. jsdom tests / SSR)
      try {
        return Promise.resolve(handleWorkerRequest(fullRequest));
      } catch (err) {
        return Promise.reject(err);
      }
    }

    return new Promise<EngineWorkerResponse>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage(fullRequest);
    });
  }

  public dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const [, entry] of this.pending) {
      entry.reject(new Error('EngineWorkerClient disposed'));
    }
    this.pending.clear();
  }
}

export const engineWorkerClient = new EngineWorkerClient();

export function sendWorkerRequest(
  request: Omit<EngineWorkerRequest, 'id'>,
): Promise<EngineWorkerResponse> {
  return engineWorkerClient.send(request);
}
