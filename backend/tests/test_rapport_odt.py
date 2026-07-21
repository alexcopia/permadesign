import zipfile
from io import BytesIO

from app.schemas.rapport import BlocRapport, RapportOdt
from app.services import rapport as service

# PNG 2x1 rouge minimal (base64).
PNG_2x1 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEklEQVR4nGP8z8Dwn4EIwDiqEF0R"
    "ABZ9Av0eOQ0hAAAAAElFTkSuQmCC"
)


def test_construire_odt_structure():
    rapport = RapportOdt(
        titre="Rapport de design",
        nom_fichier="demo",
        blocs=[
            BlocRapport(type="titre", niveau=1, texte="Scénario principal"),
            BlocRapport(type="paragraphe", texte="Description du scénario."),
            BlocRapport(type="liste", items=["Élément A", "Élément B"]),
            BlocRapport(type="image", data=PNG_2x1, legende="Vue d'ensemble"),
            BlocRapport(type="saut_page"),
            BlocRapport(type="titre", niveau=2, texte="Variante"),
        ],
    )
    contenu = service.construire_odt(rapport)

    # Un ODT est une archive zip contenant content.xml et mimetype ODT.
    with zipfile.ZipFile(BytesIO(contenu)) as archive:
        noms = archive.namelist()
        assert "content.xml" in noms
        assert archive.read("mimetype") == b"application/vnd.oasis.opendocument.text"
        # L'image a bien été intégrée dans Pictures/.
        assert any(n.startswith("Pictures/") for n in noms)
        contenu_xml = archive.read("content.xml").decode("utf-8")
        assert "Scénario principal" in contenu_xml
        assert "Élément A" in contenu_xml


def test_dimensions_png_ratio():
    import base64

    largeur, hauteur = service._dimensions_png(base64.b64decode(PNG_2x1))
    assert (largeur, hauteur) == (2, 1)
