// Marque discrète d'une explication, donnée en infobulle au survol. Le texte
// n'est à lire qu'une fois : il n'encombre pas la fiche.
export function Aide({ texte }: { texte: string }) {
  return (
    <span className="aide-infobulle" title={texte} aria-hidden="true">
      ⓘ
    </span>
  )
}
