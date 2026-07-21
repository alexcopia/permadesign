"""Rendu d'un arbre de document générique en ODT (OpenDocument Text).

Le backend ne connaît pas la structure métier du rapport (perspectives, diffs) :
il convertit simplement l'arbre de blocs composé par le frontend. Toute la
logique de composition reste côté client.
"""

import base64
import struct
from io import BytesIO

from odf.draw import Frame, Image
from odf.opendocument import OpenDocumentText
from odf.style import (
    Footer,
    Header,
    MasterPage,
    PageLayout,
    PageLayoutProperties,
    ParagraphProperties,
    Style,
    TabStop,
    TabStops,
    TextProperties,
)
from odf.text import (
    H,
    IndexEntryLinkEnd,
    IndexEntryLinkStart,
    IndexEntryPageNumber,
    IndexEntryTabStop,
    IndexEntryText,
    IndexTitleTemplate,
    List,
    ListItem,
    P,
    TableOfContent,
    TableOfContentEntryTemplate,
    TableOfContentSource,
)

from ..schemas.rapport import RapportOdt

_TAILLES_TITRE = {1: "18pt", 2: "14pt", 3: "12pt"}


def _dimensions_png(donnees: bytes) -> tuple[int, int]:
    """Largeur/hauteur d'un PNG lues dans l'entête IHDR (octets 16..24)."""
    if len(donnees) >= 24 and donnees[:8] == b"\x89PNG\r\n\x1a\n":
        largeur, hauteur = struct.unpack(">II", donnees[16:24])
        if largeur and hauteur:
            return largeur, hauteur
    return 4, 3  # ratio de repli


def _decoder_image(data: str) -> bytes:
    # Accepte une data URL ("data:image/png;base64,....") ou du base64 brut.
    brut = data.split(",", 1)[-1] if data.startswith("data:") else data
    return base64.b64decode(brut)


def _styles_titres(doc: OpenDocumentText) -> None:
    saut = Style(name="SautPage", family="paragraph")
    saut.addElement(ParagraphProperties(breakbefore="page"))
    doc.automaticstyles.addElement(saut)

    # Titre du document (paragraphe, pas un titre de plan → absent de la TDM).
    titre_doc = Style(name="TitreDocument", family="paragraph")
    titre_doc.addElement(TextProperties(fontweight="bold", fontsize="24pt"))
    titre_doc.addElement(ParagraphProperties(marginbottom="0.6cm"))
    doc.styles.addElement(titre_doc)

    # Styles d'entrée de table des matières : tabulation droite (numéro de page
    # aligné à droite, points de conduite).
    for niveau, retrait in ((1, "0cm"), (2, "0.6cm")):
        style = Style(name=f"Contents {niveau}", family="paragraph")
        tabs = TabStops()
        tabs.addElement(TabStop(position="16.5cm", type="right", leaderstyle="dotted", leadertext="."))
        props = ParagraphProperties(marginleft=retrait)
        props.addElement(tabs)
        style.addElement(props)
        doc.styles.addElement(style)
    for niveau, taille in _TAILLES_TITRE.items():
        style = Style(name=f"TitreRapport{niveau}", family="paragraph")
        style.addElement(TextProperties(fontweight="bold", fontsize=taille))
        style.addElement(ParagraphProperties(margintop="0.45cm", marginbottom="0.2cm"))
        doc.styles.addElement(style)
        # Variante « saut de page avant » du même titre.
        avec_saut = Style(name=f"TitreRapport{niveau}Saut", family="paragraph")
        avec_saut.addElement(TextProperties(fontweight="bold", fontsize=taille))
        avec_saut.addElement(
            ParagraphProperties(margintop="0.45cm", marginbottom="0.2cm", breakbefore="page")
        )
        doc.styles.addElement(avec_saut)


def _ajouter_sommaire(doc: OpenDocumentText) -> None:
    """Vraie table des matières (champ ODT) : cliquable, paginée, niveaux 1-2."""
    toc = TableOfContent(name="Sommaire")
    source = TableOfContentSource(outlinelevel=2, useoutlinelevel="true")
    gabarit_titre = IndexTitleTemplate()
    gabarit_titre.addText("Sommaire")
    source.addElement(gabarit_titre)
    for niveau in (1, 2):
        gabarit = TableOfContentEntryTemplate(outlinelevel=niveau, stylename=f"Contents {niveau}")
        gabarit.addElement(IndexEntryLinkStart())
        gabarit.addElement(IndexEntryText())
        gabarit.addElement(IndexEntryTabStop(type="right", leaderchar="."))
        gabarit.addElement(IndexEntryPageNumber())
        gabarit.addElement(IndexEntryLinkEnd())
        source.addElement(gabarit)
    toc.addElement(source)
    doc.text.addElement(toc)


def _entete_pied(doc: OpenDocumentText, entete: str | None, pied: str | None) -> None:
    """Applique un en-tête et un pied de page répétés (via le master page)."""
    if not entete and not pied:
        return
    # Réutilise le master page existant (« Standard ») pour ne pas le dupliquer.
    master = next(
        (m for m in doc.masterstyles.childNodes if getattr(m, "tagName", "") == "style:master-page"),
        None,
    )
    if master is None:
        layout = PageLayout(name="MpLayout")
        layout.addElement(
            PageLayoutProperties(
                pagewidth="21cm",
                pageheight="29.7cm",
                margintop="2cm",
                marginbottom="2cm",
                marginleft="2cm",
                marginright="2cm",
            )
        )
        doc.automaticstyles.addElement(layout)
        master = MasterPage(name="Standard", pagelayoutname="MpLayout")
        doc.masterstyles.addElement(master)
    if entete:
        en_tete = Header()
        en_tete.addElement(P(text=entete))
        master.addElement(en_tete)
    if pied:
        pied_page = Footer()
        pied_page.addElement(P(text=pied))
        master.addElement(pied_page)


def construire_odt(rapport: RapportOdt) -> bytes:
    doc = OpenDocumentText()
    _styles_titres(doc)
    _entete_pied(doc, rapport.entete, rapport.pied_de_page)

    # Titre du document : paragraphe stylé (pas un titre de plan → hors TDM).
    doc.text.addElement(P(stylename="TitreDocument", text=rapport.titre))

    for bloc in rapport.blocs:
        if bloc.type == "sommaire":
            _ajouter_sommaire(doc)
        elif bloc.type == "saut_page":
            doc.text.addElement(P(stylename="SautPage"))
        elif bloc.type == "titre":
            niveau = min(max(bloc.niveau, 1), 3)
            style = f"TitreRapport{niveau}{'Saut' if bloc.saut_avant else ''}"
            doc.text.addElement(H(outlinelevel=niveau, stylename=style, text=bloc.texte or ""))
        elif bloc.type == "paragraphe":
            doc.text.addElement(P(text=bloc.texte or ""))
        elif bloc.type == "liste":
            liste = List()
            for item in bloc.items or []:
                element = ListItem()
                element.addElement(P(text=item))
                liste.addElement(element)
            doc.text.addElement(liste)
        elif bloc.type == "image" and bloc.data:
            donnees = _decoder_image(bloc.data)
            largeur_px, hauteur_px = _dimensions_png(donnees)
            largeur_cm = bloc.largeur_cm
            hauteur_cm = round(largeur_cm * hauteur_px / largeur_px, 2)
            href = doc.addPictureFromString(donnees, "image/png")
            cadre = Frame(
                width=f"{largeur_cm}cm",
                height=f"{hauteur_cm}cm",
                anchortype="paragraph",
            )
            cadre.addElement(Image(href=href))
            paragraphe = P()
            paragraphe.addElement(cadre)
            doc.text.addElement(paragraphe)
            if bloc.legende:
                doc.text.addElement(P(text=bloc.legende))

    tampon = BytesIO()
    doc.save(tampon)
    return tampon.getvalue()
