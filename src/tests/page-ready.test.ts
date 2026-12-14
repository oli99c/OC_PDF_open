import { describe, it, expect, vi } from 'vitest';
import { onPageReady } from '../js/i18n/i18n';

describe('onPageReady', () => {
  it('runs the callback once translations and the DOM are ready', async () => {
    const callback = vi.fn();
    onPageReady(callback);
    await vi.waitFor(() => expect(callback).toHaveBeenCalledTimes(1));
  });

  it('runs every registered callback exactly once', async () => {
    const first = vi.fn();
    const second = vi.fn();
    onPageReady(first);
    onPageReady(second);
    await vi.waitFor(() => {
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
    });
  });
});

describe('onPageReady file drops', () => {
  it('keeps the browser from opening a dropped file until the page is ready', async () => {
    let ready = false;
    onPageReady(() => {
      ready = true;
    });
    const early = new Event('drop', { cancelable: true });
    window.dispatchEvent(early);
    expect(ready).toBe(false);
    expect(early.defaultPrevented).toBe(true);

    await vi.waitFor(() => expect(ready).toBe(true));
    const late = new Event('drop', { cancelable: true });
    window.dispatchEvent(late);
    expect(late.defaultPrevented).toBe(false);
  });

  it('hands a file dropped before the page is ready to the tool once it is', async () => {
    document.body.innerHTML =
      '<div id="drop-zone"><input id="file-input" type="file" multiple></div>';
    const received: string[] = [];
    onPageReady(() => {
      document.getElementById('drop-zone')!.addEventListener('drop', (e) => {
        const files = (e as DragEvent).dataTransfer!.files;
        received.push(...Array.from(files).map((f) => f.name));
      });
    });
    const file = new File(['%PDF-1.4'], 'facture.pdf', {
      type: 'application/pdf',
    });
    const drop = new Event('drop', { cancelable: true }) as DragEvent;
    Object.defineProperty(drop, 'dataTransfer', { value: { files: [file] } });
    window.dispatchEvent(drop);

    await vi.waitFor(() => expect(received).toEqual(['facture.pdf']));
  });

  it('does not hand over again a file chosen while a slow initialization runs', async () => {
    document.body.innerHTML = '<input id="file-input" type="file">';
    const change = vi.fn();
    let finishInit = () => {};
    let listening = false;
    onPageReady(async () => {
      document.getElementById('file-input')!.addEventListener('change', change);
      listening = true;
      // moteur long à charger (LibreOffice…)
      await new Promise<void>((r) => (finishInit = r));
    });
    await vi.waitFor(() => expect(listening).toBe(true));
    const input = document.getElementById('file-input')!;
    Object.defineProperty(input, 'files', {
      value: [new File(['%PDF-1.4'], 'note.docx')],
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
    finishInit();
    await new Promise((r) => setTimeout(r, 20));
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('does nothing after ready when no file was dropped early', async () => {
    document.body.innerHTML = '<input id="file-input" type="file">';
    const change = vi.fn();
    let ready = false;
    onPageReady(() => {
      document.getElementById('file-input')!.addEventListener('change', change);
      ready = true;
    });
    await vi.waitFor(() => expect(ready).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(change).not.toHaveBeenCalled();
  });
});
