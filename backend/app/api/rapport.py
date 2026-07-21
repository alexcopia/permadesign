from fastapi import APIRouter, Response

from ..schemas.rapport import RapportConfigOut, RapportOdt
from ..services import rapport as service
from ..services import rapport_config

router = APIRouter(tags=["rapport"])

MEDIA_ODT = "application/vnd.oasis.opendocument.text"


@router.get("/rapport-config", response_model=RapportConfigOut)
def obtenir_rapport_config() -> RapportConfigOut:
    """Paramétrage éditable du rapport (textes d'introduction, en-tête/pied)."""
    return rapport_config.charger()


@router.post("/rapport-odt")
def generer_rapport_odt(rapport: RapportOdt) -> Response:
    """Convertit un arbre de document générique en fichier ODT téléchargeable."""
    contenu = service.construire_odt(rapport)
    nom = (rapport.nom_fichier or "rapport").strip() or "rapport"
    return Response(
        content=contenu,
        media_type=MEDIA_ODT,
        headers={"Content-Disposition": f'attachment; filename="{nom}.odt"'},
    )
