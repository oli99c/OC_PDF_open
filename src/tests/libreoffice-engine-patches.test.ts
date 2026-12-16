import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Corrections locales du moteur, à réappliquer à chaque mise à jour
// (public/libreoffice-wasm/PATCHES.md).
const read = (name: string) =>
  readFileSync(resolve(process.cwd(), 'public/libreoffice-wasm', name), 'utf8');

describe('corrections du moteur LibreOffice', () => {
  it('garde assez de threads en réserve pour une conversion de tableur', () => {
    const size = Number(
      read('soffice.js').match(/pthreadPoolSize=(\d+);/)?.[1]
    );
    expect(size).toBeGreaterThanOrEqual(8);
  });

  it('démarre avec les préférences utilisateur en lecture seule', () => {
    expect(read('browser.worker.global.js')).toContain(
      '.replace(" user:!"," user:*")'
    );
  });
});
