import DOMPurify from 'dompurify'
import { Marked } from 'marked'

const marked = new Marked({ breaks: true, gfm: true })

// Markdown → HTML sûr. `marked` laisse passer le HTML brut et les liens
// `javascript:` : le texte venant d'un autre utilisateur, tout rendu inséré dans
// la page doit passer par ici. Les styles et formulaires sont retirés aussi
// (une annotation ne doit pas pouvoir imiter l'interface).
export function rendreMarkdown(texte: string): string {
  return DOMPurify.sanitize(marked.parse(texte || '', { async: false }), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['style', 'class', 'id'],
  })
}
