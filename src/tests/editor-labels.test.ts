// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { traduireLibellesEditeur } from '../js/utils/editor-labels';

describe('libellés de l’éditeur', () => {
  it('traduit attributs et textes des contrôles, pas le texte du document', async () => {
    const racine = document.createElement('div');
    racine.innerHTML =
      '<button aria-label="Open File" title="Open File">Close</button>' +
      '<span class="text-layer">Close</span>' +
      '<button title="Close rapport.pdf"></button>';
    document.body.append(racine);
    traduireLibellesEditeur(racine, 'fr');
    const [b1, , b2] = Array.from(racine.children);
    expect(b1.getAttribute('aria-label')).toBe('Ouvrir un fichier');
    expect(b1.textContent).toBe('Fermer');
    expect(racine.querySelector('span')!.textContent).toBe('Close');
    expect(b2.getAttribute('title')).toBe('Fermer rapport.pdf');

    const ajout = document.createElement('button');
    ajout.title = 'Hide magnifier';
    racine.append(ajout);
    await new Promise((r) => setTimeout(r, 0));
    expect(ajout.title).toBe('Masquer la loupe');
  });

  it('ne fait rien en anglais', () => {
    const racine = document.createElement('div');
    racine.innerHTML = '<button title="Open File"></button>';
    expect(traduireLibellesEditeur(racine, 'en')).toBeNull();
    expect(racine.firstElementChild!.getAttribute('title')).toBe('Open File');
  });
});
