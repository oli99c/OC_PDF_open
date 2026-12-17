import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const CUSTOM = { pymupdf: 'https://cdn.jsdelivr.net/npm/autre/' };

async function load(locked: boolean) {
  vi.stubEnv('VITE_LOCK_SETTINGS', locked ? 'true' : '');
  vi.resetModules();
  localStorage.setItem('bentopdf:wasm-providers', JSON.stringify(CUSTOM));
  localStorage.setItem('compactMode', 'true');
  localStorage.setItem('fullWidthMode', 'false');
  localStorage.setItem('bentopdf-language', 'fr');
  const { WasmProvider, showWasmRequiredDialog } =
    await import('../js/utils/wasm-provider');
  const { getStoredItem } = await import('../js/utils/safe-storage');
  return { WasmProvider, showWasmRequiredDialog, getStoredItem };
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllEnvs());

describe('VITE_LOCK_SETTINGS', () => {
  it('ignores settings saved on the workstation when locked', async () => {
    const m = await load(true);
    expect(m.WasmProvider.isUserConfigured('pymupdf')).toBe(false);
    expect(m.WasmProvider.getUrl('pymupdf')).not.toBe(CUSTOM.pymupdf);
    expect(m.getStoredItem('compactMode')).toBeNull();
    expect(m.getStoredItem('fullWidthMode')).toBeNull();
    expect(m.getStoredItem('bentopdf-language')).toBe('fr');
  });

  it('offers no link to the advanced settings when locked', async () => {
    const m = await load(true);
    m.showWasmRequiredDialog('pymupdf');
    expect(document.querySelector('#wasm-modal-cancel')).not.toBeNull();
    expect(document.querySelector('#wasm-modal-configure')).toBeNull();
  });

  it('keeps saved settings when not locked', async () => {
    const m = await load(false);
    expect(m.WasmProvider.getUrl('pymupdf')).toBe(CUSTOM.pymupdf);
    expect(m.getStoredItem('compactMode')).toBe('true');
    m.showWasmRequiredDialog('pymupdf');
    expect(document.querySelector('#wasm-modal-configure')).not.toBeNull();
  });
});
