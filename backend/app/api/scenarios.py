import base64

from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.orm import Session

from ..db import SESSION
from ..dependencies import (
    exiger_lecture_scenario,
    exiger_proprietaire_scenario,
    exiger_role_editeur_scenario,
    get_climat_port,
    get_current_user,
    get_pedologie_port,
)
from ..models import Scenario, User, VersionScenario
from ..ports.climat import ClimatPort
from ..ports.pedologie import PedologiePort
from ..schemas.avancement import AvancementOut
from ..schemas.hydraulique import HydrauliqueOut
from ..schemas.modele_terrain import ModeleTerrainOut
from ..schemas.scenario import (
    DupliquerRequest,
    PartageIn,
    PartageOut,
    PropositionVersionOut,
    ScenarioCreate,
    ScenarioUpdate,
    VersionCreate,
    VersionDetailOut,
    VersionOut,
    ScenarioDetailOut,
    ScenarioOut,
    VerrouActionOut,
    VerrouOut,
    VisibiliteUpdate,
)
from ..services import avancement, caracterisations
from ..services import elements as elements_service
from ..services import hydraulique as hydraulique_service
from ..services import modele_terrain as modele_service
from ..services import flux as flux_service
from ..services import partages as partages_service
from ..services import permissions
from ..services import perspectives as perspectives_service
from ..services import scenarios as service
from ..services import terrains as terrains_service
from ..services import verrou as verrou_service
from ..services import versions as versions_service

router = APIRouter(tags=["scenarios"])


@router.post("/terrains/{terrain_id}/scenarios", response_model=ScenarioOut, status_code=201)
def creer_scenario(
    terrain_id: int,
    data: ScenarioCreate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    """Nouveau scénario : initial (terrain vide) ou dérivé d'un scénario du
    terrain (instantané immuable du parent pris d'office, puis copie)."""
    terrain = terrains_service.obtenir_terrain(session, terrain_id)
    if data.depuis_scenario_id is None:
        if not permissions.peut_editer_terrain(session, terrain, user):
            raise HTTPException(status_code=403, detail="Terrain non modifiable")
        return service.creer_scenario(session, terrain_id, data, owner_id=user.id)
    # Dérivation : comme la duplication, ouverte à qui peut lire le scénario de
    # départ (le nouveau scénario lui appartient).
    parent = service.obtenir_scenario(session, data.depuis_scenario_id)
    if parent.terrain_id != terrain_id:
        raise HTTPException(status_code=422, detail="Le scénario de départ appartient à un autre terrain")
    if not permissions.peut_lire(session, parent, user):
        raise HTTPException(status_code=403, detail="Accès au scénario de départ refusé")
    return versions_service.deriver_scenario(
        session, parent.id, data.nom, description=data.description, owner_id=user.id
    )


@router.get("/terrains/{terrain_id}/scenarios", response_model=list[ScenarioOut])
def lister_scenarios(
    terrain_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
):
    return [
        s
        for s in service.lister_scenarios(session, terrain_id)
        if permissions.peut_lire(session, s, user)
    ]


@router.get("/scenarios/{scenario_id}", response_model=ScenarioDetailOut)
def obtenir_scenario(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    taille = scenario.terrain.taille_cellule_m
    # Modelé du terrain à jour (volumes des ouvrages), recalculé si besoin.
    modele_service.a_jour(session, scenario)
    etat = verrou_service.etat(scenario, user)
    return {
        "id": scenario.id,
        "terrain_id": scenario.terrain_id,
        "nom": scenario.nom,
        "modele_evaluation": scenario.modele_evaluation,
        "version_evaluation": scenario.version_evaluation,
        "owner_id": scenario.owner_id,
        "visibilite": scenario.visibilite,
        "est_reference": scenario.est_reference,
        "description": scenario.description,
        "version_origine": scenario.version_origine,
        "derniere_version": scenario.derniere_version,
        "elements": [
            elements_service.serialiser(e) for e in service.elements_du_scenario(session, scenario)
        ],
        "flux": [flux_service.serialiser(session, f, taille) for f in scenario.flux],
        "perspectives": [
            perspectives_service.serialiser(session, p) for p in scenario.perspectives
        ],
        "annotations": scenario.annotations,
        "nb_signalements_en_attente": service.nb_signalements_en_attente(session, scenario_id),
        "mon_role": permissions.role_effectif(session, scenario, user),
        "proprietaire": scenario.owner.nom if scenario.owner else None,
        "editeur_actif": etat["editeur_actif"],
        "je_suis_editeur": etat["je_suis_editeur"],
    }


@router.get("/scenarios/{scenario_id}/hydraulique", response_model=HydrauliqueOut)
async def obtenir_hydraulique(
    scenario_id: int,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
    climat: ClimatPort = Depends(get_climat_port),
    pedologie: PedologiePort = Depends(get_pedologie_port),
):
    """Dimensionnement des baissières : surface d'alimentation, débits de pointe,
    volumes ruisselés et retenus. Estimations, recalculées à chaque demande."""
    terrain = scenario.terrain
    donnees = hydraulique_service.rassembler(
        scenario,
        await caracterisations.obtenir(session, terrain, "climat", climat),
        await caracterisations.obtenir_precipitations(session, terrain, climat),
        await caracterisations.obtenir(session, terrain, "pedologie", pedologie),
    )
    # Estimations mises en cache : enregistrées avant un calcul qui peut durer.
    session.commit()
    return await run_in_threadpool(hydraulique_service.calculer, donnees)


@router.get(
    "/scenarios/{scenario_id}/avancement",
    response_model=AvancementOut | None,
    dependencies=[Depends(exiger_lecture_scenario)],
)
def obtenir_avancement(scenario_id: int):
    """Avancement du calcul en cours sur le scénario (tracé des baissières,
    terrassement) ; null s'il n'y en a pas."""
    return avancement.en_cours(scenario_id)


@router.get("/scenarios/{scenario_id}/modele-terrain", response_model=ModeleTerrainOut)
def obtenir_modele_terrain(
    scenario_id: int,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    """Modelé du terrain du scénario : patchs Δz des ouvrages à ajouter au MNT
    initial (jamais modifié) et bilan déblai / remblai, en place."""
    modele_service.a_jour(session, scenario)
    mnt = scenario.terrain.mnt
    patchs = []
    if mnt is not None:
        modeles = sorted(
            (e.modele_terrain for e in scenario.elements if e.modele_terrain is not None),
            key=lambda m: m.ordre,
        )
        for m in modeles:
            p = modele_service.patch_affichage(m, mnt.pas_m / 2)
            p["deltas_b64"] = base64.b64encode(p.pop("deltas")).decode()
            patchs.append(p)
    return {
        "disponible": mnt is not None,
        "patchs": patchs,
        "bilan": modele_service.bilan(scenario),
    }


@router.post("/scenarios/{scenario_id}/dupliquer", response_model=ScenarioOut, status_code=201)
def dupliquer_scenario(
    scenario_id: int,
    data: DupliquerRequest,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    _: Scenario = Depends(exiger_lecture_scenario),
):
    # Dérivation : instantané immuable de l'original, puis copie.
    return versions_service.deriver_scenario(session, scenario_id, data.nom, owner_id=user.id)


@router.put("/scenarios/{scenario_id}", response_model=ScenarioOut)
def modifier_scenario(
    data: ScenarioUpdate,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_role_editeur_scenario),
):
    """Nom et description du scénario."""
    return service.modifier_scenario(session, scenario, data)


# --- Versions (instantanés immuables) -----------------------------------------


def _version_out(version: VersionScenario, detail: bool = False) -> dict:
    sortie = {
        **{c: getattr(version, c) for c in ("id", "scenario_id", "version", "nom", "description", "origine", "cree_le")},
        "auteur": version.auteur.nom if version.auteur else None,
        "livraisons": [
            {
                **{
                    c: getattr(l, c)
                    for c in ("id", "livrable_id", "habitat_id", "habitat_libelle", "indice", "livre_le")
                },
                "auteur": l.auteur.nom if l.auteur else None,
            }
            for l in version.livraisons
        ],
    }
    if detail:
        sortie["contenu"] = version.contenu
    return sortie


@router.get("/scenarios/{scenario_id}/versions", response_model=list[VersionOut])
def lister_versions(
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    return [_version_out(v) for v in versions_service.lister_versions(session, scenario.id)]


@router.get("/scenarios/{scenario_id}/versions/proposition", response_model=PropositionVersionOut)
def proposition_version(
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    """Numéro proposé pour la prochaine version, et dernière version si l'état
    n'a pas changé depuis."""
    courante = versions_service.version_courante(session, scenario)
    return {
        "version": versions_service.proposer_version(scenario),
        "inchangee_depuis": courante.version if courante else None,
    }


@router.post("/scenarios/{scenario_id}/versions", response_model=VersionOut, status_code=201)
def creer_version(
    data: VersionCreate,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_role_editeur_scenario),
):
    """Instantané immuable du scénario, nommé et numéroté."""
    version = versions_service.creer_version(
        session, scenario, data.nom, version=data.version, description=data.description, auteur_id=user.id
    )
    return _version_out(version)


@router.get("/scenarios/{scenario_id}/versions/{version_id}", response_model=VersionDetailOut)
def obtenir_version(
    version_id: int,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    return _version_out(versions_service.obtenir_version(session, scenario.id, version_id), detail=True)


@router.put("/scenarios/{scenario_id}/reference", response_model=ScenarioOut)
def definir_reference(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    """Désigne le scénario de référence du terrain (repère de travail, sans effet
    sur la livraison à l'ERP) : décision du propriétaire du terrain."""
    if not permissions.peut_editer_terrain(session, scenario.terrain, user):
        raise HTTPException(
            status_code=403,
            detail="Seul le propriétaire du terrain désigne le scénario de référence",
        )
    return service.definir_reference(session, scenario)


# --- Partage & visibilité (propriétaire) -------------------------------------

@router.put("/scenarios/{scenario_id}/visibilite", response_model=ScenarioOut)
def definir_visibilite(
    scenario_id: int,
    data: VisibiliteUpdate,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
):
    partages_service.definir_visibilite(session, scenario, data.visibilite)
    return scenario


@router.get("/scenarios/{scenario_id}/partages", response_model=list[PartageOut])
def lister_partages(
    scenario_id: int,
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
):
    return partages_service.lister(scenario)


@router.post("/scenarios/{scenario_id}/partages", response_model=PartageOut, status_code=201)
def ajouter_partage(
    scenario_id: int,
    data: PartageIn,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
):
    return partages_service.ajouter(session, scenario, data.email, data.role)


@router.delete("/scenarios/{scenario_id}/partages/{user_id}", status_code=204)
def retirer_partage(
    scenario_id: int,
    user_id: int,
    session: Session = SESSION,
    scenario: Scenario = Depends(exiger_proprietaire_scenario),
):
    partages_service.retirer(session, scenario, user_id)


# --- Verrou d'édition ---------------------------------------------------------

@router.get("/scenarios/{scenario_id}/verrou", response_model=VerrouOut)
def etat_verrou(
    scenario_id: int,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    return verrou_service.etat(scenario, user)


@router.post("/scenarios/{scenario_id}/verrou/acquerir", response_model=VerrouActionOut)
def acquerir_verrou(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_role_editeur_scenario),
):
    est_proprietaire = permissions.est_proprietaire(session, scenario, user)
    return verrou_service.acquerir(session, scenario, user, est_proprietaire)


@router.post("/scenarios/{scenario_id}/verrou/battement", response_model=VerrouActionOut)
def battement_verrou(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_role_editeur_scenario),
):
    return verrou_service.battre(session, scenario, user)


@router.post("/scenarios/{scenario_id}/verrou/liberer", status_code=204)
def liberer_verrou(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    verrou_service.liberer(session, scenario, user)


@router.get("/scenarios/{scenario_id}/versions/{version_id}/scenario", response_model=ScenarioDetailOut)
def scenario_a_la_version(
    version_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
    scenario: Scenario = Depends(exiger_lecture_scenario),
):
    """Le scénario tel qu'il était à cette version, en lecture seule."""
    version = versions_service.obtenir_version(session, scenario.id, version_id)
    sortie = _version_out(version)
    if user.scenario_ouvert is not None:
        sortie["livraisons"] = []  # un client n'a pas à connaître les autres habitats
    return versions_service.scenario_depuis_version(session, version, sortie)
