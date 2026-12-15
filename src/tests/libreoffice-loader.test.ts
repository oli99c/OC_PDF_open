import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Moteur simulé : le 1er démarrage cale (aucune progression, jamais prêt),
// les suivants réussissent.
const engines = vi.hoisted(() => ({ created: 0, terminated: 0 }));

vi.mock('@matbee/libreoffice-converter/browser', () => ({
  WorkerBrowserConverter: class {
    worker = { terminate: () => engines.terminated++ };
    private n = ++engines.created;
    constructor(private opts: { onProgress?: (i: unknown) => void }) {}
    initialize() {
      this.opts.onProgress?.({ phase: 'loading', percent: 69, message: '' });
      if (this.n === 1) return new Promise<void>(() => {});
      return Promise.resolve();
    }
    destroy() {
      return new Promise<void>(() => {}); // ne répond pas non plus
    }
  },
}));

describe('LibreOffice engine start', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    engines.created = 0;
    engines.terminated = 0;
    globalThis.fetch = vi.fn(
      async () => new Response(new Uint8Array([1, 2]))
    ) as never;
    URL.createObjectURL = vi.fn(() => 'blob:x');
  });
  afterEach(() => vi.useRealTimers());

  it('restarts an engine that stalls during start-up', async () => {
    const { LibreOfficeConverter } =
      await import('../js/utils/libreoffice-loader');
    const messages: string[] = [];
    const c = new LibreOfficeConverter('/lo/');
    const ready = c.initialize((p) => messages.push(p.message));
    await vi.advanceTimersByTimeAsync(40_000);
    await ready;
    expect(c.isReady()).toBe(true);
    expect(engines.created).toBe(2);
    // le worker calé est bien arrêté, même si destroy() ne répond pas
    expect(engines.terminated).toBe(1);
    expect(messages.some((m) => /2\/3/.test(m))).toBe(true);
  });
});
