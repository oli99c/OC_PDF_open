// Mode épuré : quand la liste d'outils est courte, regroupe les catégories pour
// un accueil régulier (pas de catégorie isolée d'un seul outil).
interface Categorie<T> {
  name: string;
  tools: T[];
}

const A_PART = ['Popular Tools', 'Favorites'];
const PAR_LIGNE = 5;

export function regrouperCategories<C extends Categorie<unknown>>(
  categories: C[]
): C[] {
  let liste = categories.map((c) => ({ ...c, tools: [...c.tools] }));

  // 1. « Convertir en PDF » + « Convertir depuis le PDF » → « Convertir »,
  //    si l'ensemble tient sur une ligne.
  const vers = liste.find((c) => c.name === 'Convert to PDF');
  const depuis = liste.find((c) => c.name === 'Convert from PDF');
  if (vers && depuis && vers.tools.length + depuis.tools.length <= PAR_LIGNE) {
    vers.name = 'Convert';
    vers.tools.push(...depuis.tools);
    liste = liste.filter((c) => c !== depuis);
  }

  // 2. Une catégorie réduite à un outil rejoint « Organiser et gérer ».
  const accueil = liste.find((c) => c.name === 'Organize & Manage');
  if (accueil) {
    const seules = liste.filter(
      (c) => c !== accueil && !A_PART.includes(c.name) && c.tools.length === 1
    );
    if (accueil.tools.length + seules.length <= PAR_LIGNE) {
      accueil.tools.unshift(...seules.flatMap((c) => c.tools));
      liste = liste.filter((c) => !seules.includes(c));
    }
  }
  return liste as C[];
}
