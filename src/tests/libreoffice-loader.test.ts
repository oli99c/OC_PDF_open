import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Moteur simulé : selon le scénario, le 1er démarrage ou la 1re conversion
// cale (aucune réponse) ; les moteurs suivants fonctionnent.
const engines = vi.hoisted(() => ({
  created: 0,
  terminated: 0,
  stallStartOf: 0,
  stallConvertOf: 0,
  slowCompileMs: 0,
  slowConvertMs: 0,
}));

vi.mock('@matbee/libreoffice-converter/browser', () => ({
  WorkerBrowserConverter: class {
    worker = { terminate: () => engines.terminated++ };
    private n = ++engines.created;
    constructor(private opts: { onProgress?: (i: unknown) => void }) {}
    initialize() {
      this.opts.onProgress?.({ phase: 'loading', percent: 69, message: '' });
      const initStage = () =>
        this.opts.onProgress?.({
          phase: 'converting',
          percent: 69,
          message: 'Initializing LibreOfficeKit...',
        });
      if (engines.slowCompileMs > 0)
        return new Promise<void>((r) =>
          setTimeout(() => {
            initStage();
            r();
          }, engines.slowCompileMs)
        );
      initStage();
      if (this.n === engines.stallStartOf) return new Promise<void>(() => {});
      return Promise.resolve();
    }
    convert() {
      if (this.n === engines.stallConvertOf) return new Promise(() => {});
      const pdf = {
        data: new Uint8Array([37, 80, 68, 70]),
        mimeType: 'application/pdf',
      };
      return new Promise((r) =>
        setTimeout(() => r(pdf), engines.slowConvertMs)
      );
    }
    destroy() {
      return new Promise<void>(() => {}); // ne répond pas non plus
    }
  },
}));

describe('LibreOffice engine watchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.assign(engines, {
      created: 0,
      terminated: 0,
      stallStartOf: 0,
      stallConvertOf: 0,
      slowCompileMs: 0,
      slowConvertMs: 0,
    });
    globalThis.fetch = vi.fn(
      async () => new Response(new Uint8Array([1, 2]))
    ) as never;
    URL.createObjectURL = vi.fn(() => 'blob:x');
  });
  afterEach(() => vi.useRealTimers());

  it('restarts an engine that stalls during start-up', async () => {
    engines.stallStartOf = 1;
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
    expect(messages.some((m) => /2\/4/.test(m))).toBe(true);
  });

  it('leaves a slow compilation alone', async () => {
    engines.slowCompileMs = 60_000;
    const { LibreOfficeConverter } =
      await import('../js/utils/libreoffice-loader');
    const c = new LibreOfficeConverter('/lo/');
    const ready = c.initialize();
    await vi.advanceTimersByTimeAsync(65_000);
    await ready;
    expect(engines.created).toBe(1);
    expect(engines.terminated).toBe(0);
  });

  it('restarts the engine and converts again when a conversion hangs', async () => {
    engines.stallConvertOf = 1;
    const { LibreOfficeConverter } =
      await import('../js/utils/libreoffice-loader');
    const c = new LibreOfficeConverter('/lo/');
    await c.initialize();
    const pdf = c.convertToPdf(new File(['x'], 'balance.xlsx'));
    await vi.advanceTimersByTimeAsync(200_000);
    const blob = await pdf;
    expect(blob.type).toBe('application/pdf');
    expect(engines.created).toBe(2);
    expect(engines.terminated).toBe(1);
  });

  it.each([
    [170_000, 1], // moins de 3 min : jamais interrompue
    [600_000, 2], // 10 min : aboutit à la relance, qui a plus de temps
  ])('lets a %i ms conversion finish', async (ms, moteurs) => {
    engines.slowConvertMs = ms;
    const { LibreOfficeConverter } =
      await import('../js/utils/libreoffice-loader');
    const c = new LibreOfficeConverter('/lo/');
    await c.initialize();
    const pdf = c.convertToPdf(new File(['x'], 'balance.xlsx'));
    await vi.advanceTimersByTimeAsync(ms + 200_000);
    expect((await pdf).type).toBe('application/pdf');
    expect(engines.created).toBe(moteurs);
  });
});
