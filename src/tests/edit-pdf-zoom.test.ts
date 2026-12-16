import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// La visionneuse garde la page masquée tant que son module de zoom n'a pas
// calculé un niveau, ce qu'elle ne fait au chargement que pour les modes
// nommés. Un niveau chiffré laisse l'éditeur vide, sans message d'erreur.
describe('zoom d’ouverture de l’éditeur', () => {
  it('utilise un mode nommé, jamais un niveau chiffré', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/js/logic/edit-pdf-page.ts'),
      'utf8'
    );
    const level = source.match(/defaultZoomLevel:\s*([^\s,}]+)/)?.[1];
    expect(["'automatic'", "'fit-width'", "'fit-page'"]).toContain(level);
  });
});
