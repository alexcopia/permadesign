import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import (
    get_altimetrie_port,
    get_climat_port,
    get_current_user,
    get_pedologie_port,
)
from ..models import Terrain, User
from ..ports.altimetrie import AltimetrieErreur, AltimetriePort
from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
from ..schemas.climat import ClimatOut, ClimatSaisie
from ..schemas.element import ElementCreate, ElementOut
from ..schemas.pedologie import PedologieOut, PedologieSaisie
from ..schemas.precipitations import PrecipitationsOut, PrecipitationsSaisie
from ..schemas.terrain import (
    CodeProposeOut,
    LimitesUpdate,
    MntOut,
    TerrainCreate,
    TerrainOut,
    TerrainUpdate,
)
from ..services import caracterisations
from ..services import elements as elements_service
from ..services import mnt as service_mnt
from ..services import permissions
from ..services import terrains as service

journal = logging.getLogger(__name__)

router = APIRouter(prefix="/terrains", tags=["terrains"])


@router.post("", response_model=TerrainOut, status_code=201)
async def creer_terrain(
    data: TerrainCreate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    altimetrie: AltimetriePort = Depends(get_altimetrie_port),
):
    terrain = service.creer_terrain(session, data, owner_id=user.id)
    session.commit()  # pas de verrou d'écriture pendant l'appel réseau
    # Relief réel importé d'office, sans bloquer la création si le fournisseur
    # est indisponible (réimport possible ensuite : POST /terrains/{id}/mnt).
    try:
        await service_mnt.importer_mnt(session, terrain, altimetrie)
    except AltimetrieErreur as exc:
        journal.warning("MNT non importé pour le terrain %s : %s", terrain.id, exc)
    return terrain


@router.get("", response_model=list[TerrainOut])
def lister_terrains(
    session: Session = SESSION, user: User = Depends(get_current_user)
):
    return [
        t for t in service.lister_terrains(session) if permissions.terrain_visible(session, t, user)
    ]


@router.get("/code-propose", response_model=CodeProposeOut)
def code_propose(
    nom: str = Query(min_length=1),
    terrain_id: int | None = Query(default=None, description="Terrain renommé (son code reste disponible)"),
    session: Session = SESSION,
):
    """Trigramme / quadrigramme libre proposé pour un nom de terrain (TST, TST2…)."""
    return CodeProposeOut(code=service.proposer_code_terrain(session, nom, sauf_terrain_id=terrain_id))


@router.get("/{terrain_id}", response_model=TerrainOut)
def obtenir_terrain(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.terrain_visible(session, terrain, user):
        raise HTTPException(status_code=403, detail="Accès au terrain refusé")
    return terrain


@router.put("/{terrain_id}", response_model=TerrainOut)
def modifier_terrain(
    terrain_id: int,
    data: TerrainUpdate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.peut_editer_terrain(session, terrain, user):
        raise HTTPException(status_code=403, detail="Terrain non modifiable")
    return service.modifier_terrain(session, terrain_id, data)


@router.put("/{terrain_id}/limites", response_model=TerrainOut)
async def modifier_limites(
    terrain_id: int,
    data: LimitesUpdate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    altimetrie: AltimetriePort = Depends(get_altimetrie_port),
):
    """Ajuste le contour et/ou déplace le terrain entier (propriétaire seul)."""
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.peut_editer_terrain(session, terrain, user):
        raise HTTPException(status_code=403, detail="Seul le propriétaire peut modifier les limites du terrain")
    service.modifier_limites(session, terrain, data)
    session.commit()  # pas de verrou d'écriture pendant l'appel réseau
    # Relief réimporté sur la nouvelle emprise ; à défaut, l'ancien (décalé) reste.
    try:
        await service_mnt.importer_mnt(session, terrain, altimetrie)
    except AltimetrieErreur as exc:
        journal.warning("MNT non réimporté pour le terrain %s : %s", terrain.id, exc)
    return terrain


# --- Modèle numérique de terrain (relief réel) ------------------------------


def _terrain_visible(session: Session, terrain_id: int, user: User) -> Terrain:
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.terrain_visible(session, terrain, user):
        raise HTTPException(status_code=403, detail="Accès au terrain refusé")
    return terrain


def _terrain_editable(session: Session, terrain_id: int, user: User) -> Terrain:
    terrain = service.obtenir_terrain(session, terrain_id)
    if not permissions.peut_editer_terrain(session, terrain, user):
        raise HTTPException(status_code=403, detail="Terrain non modifiable")
    return terrain


def _mnt_ou_404(terrain: Terrain):
    if terrain.mnt is None:
        raise HTTPException(status_code=404, detail="Aucun relief importé pour ce terrain")
    return terrain.mnt


@router.post("/{terrain_id}/mnt", response_model=MntOut)
async def importer_mnt(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    altimetrie: AltimetriePort = Depends(get_altimetrie_port),
):
    """Importe (ou réimporte) le relief réel du terrain (LiDAR HD / RGE ALTI)."""
    terrain = _terrain_editable(session, terrain_id, user)
    return await service_mnt.importer_mnt(session, terrain, altimetrie)


@router.get("/{terrain_id}/mnt", response_model=MntOut)
def obtenir_mnt(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    return _mnt_ou_404(_terrain_visible(session, terrain_id, user))


@router.get(
    "/{terrain_id}/mnt/altitudes",
    response_class=Response,
    responses={200: {"content": {"application/octet-stream": {}}}},
)
def altitudes_mnt(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    """Altitudes brutes : float32 little-endian, nb_lignes × nb_colonnes (ligne 0
    au nord). Métadonnées : GET /terrains/{id}/mnt."""
    mnt = _mnt_ou_404(_terrain_visible(session, terrain_id, user))
    return Response(content=mnt.altitudes, media_type="application/octet-stream")


@router.delete("/{terrain_id}/mnt", status_code=204)
def supprimer_mnt(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    terrain = _terrain_editable(session, terrain_id, user)
    terrain.mnt = None
    session.flush()


# --- Climat et pédologie, en cache sur le terrain (spec 11.4) -------------------


@router.get("/{terrain_id}/climat", response_model=ClimatOut)
async def climat_terrain(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    climat: ClimatPort = Depends(get_climat_port),
):
    """Zone climatique du terrain (à l'ancrage, affinée par l'altitude moyenne du
    relief importé), en cache ; la saisie manuelle prime."""
    terrain = _terrain_visible(session, terrain_id, user)
    return await caracterisations.obtenir(session, terrain, "climat", climat)


@router.put("/{terrain_id}/climat", response_model=ClimatOut)
def saisir_climat(
    terrain_id: int,
    data: ClimatSaisie,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    terrain = _terrain_editable(session, terrain_id, user)
    return caracterisations.saisir(session, terrain, "climat", data)


@router.post("/{terrain_id}/climat/reestimer", response_model=ClimatOut)
async def reestimer_climat(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    climat: ClimatPort = Depends(get_climat_port),
):
    terrain = _terrain_editable(session, terrain_id, user)
    return await caracterisations.reestimer(session, terrain, "climat", climat)


@router.get("/{terrain_id}/precipitations", response_model=PrecipitationsOut)
async def precipitations_terrain(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    climat: ClimatPort = Depends(get_climat_port),
):
    """Cumuls mensuels de pluie : moyens, décennaux et centennaux. Estimés d'après le
    climat du terrain tant qu'ils ne sont pas saisis."""
    terrain = _terrain_visible(session, terrain_id, user)
    return await caracterisations.obtenir_precipitations(session, terrain, climat)


@router.put("/{terrain_id}/precipitations", response_model=PrecipitationsOut)
def saisir_precipitations(
    terrain_id: int,
    data: PrecipitationsSaisie,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    terrain = _terrain_editable(session, terrain_id, user)
    return caracterisations.saisir_precipitations(session, terrain, data)


@router.post("/{terrain_id}/precipitations/reestimer", response_model=PrecipitationsOut)
async def reestimer_precipitations(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    climat: ClimatPort = Depends(get_climat_port),
):
    terrain = _terrain_editable(session, terrain_id, user)
    return await caracterisations.reestimer_precipitations(session, terrain, climat)


@router.get("/{terrain_id}/pedologie", response_model=PedologieOut)
async def pedologie_terrain(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    pedologie: PedologiePort = Depends(get_pedologie_port),
):
    """Sol du terrain (Unité Typologique de Sol), en cache ; la saisie manuelle
    (ex. analyse de sol) prime."""
    terrain = _terrain_visible(session, terrain_id, user)
    return await caracterisations.obtenir(session, terrain, "pedologie", pedologie)


@router.post("/{terrain_id}/zones-sol", response_model=ElementOut, status_code=201)
def creer_zone_sol(
    terrain_id: int,
    data: ElementCreate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    """Zone de sol, commune à tous les scénarios du terrain. Elle se modifie et se
    supprime ensuite comme un élément (propriétaire du terrain)."""
    terrain = _terrain_editable(session, terrain_id, user)
    return elements_service.serialiser(elements_service.creer_zone_sol(session, terrain, data))


@router.put("/{terrain_id}/pedologie", response_model=PedologieOut)
def saisir_pedologie(
    terrain_id: int,
    data: PedologieSaisie,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    terrain = _terrain_editable(session, terrain_id, user)
    return caracterisations.saisir(session, terrain, "pedologie", data)


@router.post("/{terrain_id}/pedologie/reestimer", response_model=PedologieOut)
async def reestimer_pedologie(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    pedologie: PedologiePort = Depends(get_pedologie_port),
):
    terrain = _terrain_editable(session, terrain_id, user)
    return await caracterisations.reestimer(session, terrain, "pedologie", pedologie)
