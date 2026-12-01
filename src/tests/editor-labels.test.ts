// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  arreterTraductionEditeur,
  traduireLibelle,
  traduireLibellesEditeur,
} from '../js/utils/editor-labels';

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

  it('un seul observateur actif : rouvrir l’éditeur ne les cumule pas', async () => {
    arreterTraductionEditeur();
    const espion = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const racine = document.createElement('div');
    document.body.append(racine);
    const o1 = traduireLibellesEditeur(racine, 'fr');
    traduireLibellesEditeur(racine, 'fr');
    expect(o1).not.toBeNull();
    expect(espion).toHaveBeenCalledTimes(1);
    arreterTraductionEditeur();
    expect(espion).toHaveBeenCalledTimes(2);
    // après arrêt, plus de traduction des ajouts
    const b = document.createElement('button');
    b.title = 'Open File';
    racine.append(b);
    await new Promise((r) => setTimeout(r, 0));
    expect(b.title).toBe('Open File');
    espion.mockRestore();
  });

  it('surveille aussi un shadow root rencontré après coup', async () => {
    const racine = document.createElement('div');
    document.body.append(racine);
    traduireLibellesEditeur(racine, 'fr');
    const hote = document.createElement('div');
    const ombre = hote.attachShadow({ mode: 'open' });
    racine.append(hote);
    await new Promise((r) => setTimeout(r, 0));
    const b = document.createElement('button');
    b.title = 'Hide magnifier';
    ombre.append(b);
    await new Promise((r) => setTimeout(r, 0));
    expect(b.title).toBe('Masquer la loupe');
    arreterTraductionEditeur();
  });

  it('une traduction contenant « $& » reste littérale', () => {
    const d = {
      exact: new Map([['Price', 'Prix $&']]),
      prefixes: [] as [string, string][],
    };
    expect(traduireLibelle(' Price ', d)).toBe(' Prix $& ');
  });

  it('ne fait rien en anglais', () => {
    const racine = document.createElement('div');
    racine.innerHTML = '<button title="Open File"></button>';
    expect(traduireLibellesEditeur(racine, 'en')).toBeNull();
    expect(racine.firstElementChild!.getAttribute('title')).toBe('Open File');
  });
});
