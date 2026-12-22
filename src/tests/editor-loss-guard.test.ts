import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../js/utils/disabled-tools.js', () => ({
  getEditorDisabledCategories: (): string[] => [],
}));

let page: typeof import('../js/logic/edit-pdf-page.js');
beforeAll(async () => {
  page = await import('../js/logic/edit-pdf-page.js');
}, 60_000);

describe('croix d’un onglet de l’éditeur', () => {
  const monter = () => {
    const racine = document.createElement('div').attachShadow({ mode: 'open' });
    racine.innerHTML = `
      <div role="tab" aria-selected="false"><span>a.pdf</span></div>
      <div role="tab" aria-selected="true"><span>copie a.pdf</span>
        <button aria-label="Fermer copie a.pdf"><svg></svg></button></div>
      <div role="tablist"><button role="tab" aria-selected="true">Annoter</button></div>`;
    const fermer = vi.fn();
    page.surveillerFermetureOnglet(racine, () => 'doc-copie', fermer);
    return { racine, fermer };
  };
  it('vise le document actif, pas un homonyme', () => {
    const { racine, fermer } = monter();
    racine
      .querySelector('svg')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(fermer.mock.calls).toEqual([['doc-copie']]);
  });
  it('ignore les autres onglets et boutons', () => {
    const { racine, fermer } = monter();
    racine.querySelector<HTMLElement>('span')!.click();
    racine.querySelector<HTMLElement>('[role=tablist] button')!.click();
    expect(fermer).not.toHaveBeenCalled();
  });
});

describe('modifications dans « Organiser »', () => {
  it('signale pages et numéros modifiés, puis s’arrête', () => {
    let emettre: (a: { type: string; payload?: unknown }) => void = () => {};
    const desabonner = vi.fn();
    const modifie = vi.fn();
    const arreter = page.suivreModificationsPages(
      {
        subscribe: (cb) => {
          emettre = cb;
          return desabonner;
        },
      },
      modifie
    );
    const numeros = () =>
      window.dispatchEvent(
        new CustomEvent('bento:page-labels-changed', {
          detail: { documentId: 'b' },
        })
      );
    emettre({ type: 'REFRESH_PAGES', payload: { documentId: 'z' } });
    emettre({ type: 'REFRESH_DOCUMENT', payload: { documentId: 'a' } });
    numeros();
    expect(modifie.mock.calls).toEqual([['a'], ['b']]);
    arreter();
    numeros();
    expect(desabonner).toHaveBeenCalledOnce();
    expect(modifie).toHaveBeenCalledTimes(2);
  });
});
