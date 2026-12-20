from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Annotation, Element, Perspective, Scenario, Signalement
from ..schemas.scenario import ScenarioCreate, ScenarioUpdate
from .erreurs import IntrouvableError
from .terrains import obtenir_terrain


def creer_scenario(
    session: Session, terrain_id: int, data: ScenarioCreate, owner_id: int | None = None
) -> Scenario:
    obtenir_terrain(session, terrain_id)
    # Le premier scénario d'un terrain en devient la référence (export ERP).
    premier = scenario_de_reference(session, terrain_id) is None
    scenario = Scenario(
        terrain_id=terrain_id,
        nom=data.nom,
        owner_id=owner_id,
        est_reference=premier,
        # Parti du terrain vide.
        description=(data.description or "").strip() or "Scénario initial",
    )
    session.add(scenario)
    session.flush()
    return scenario


def scenario_de_reference(session: Session, terrain_id: int) -> Scenario | None:
    return session.scalars(
        select(Scenario).where(Scenario.terrain_id == terrain_id, Scenario.est_reference)
    ).first()


def definir_reference(session: Session, scenario: Scenario) -> Scenario:
    """Désigne le scénario de référence du terrain (un seul) : le seul exporté
    vers l'ERP. Les éléments des autres scénarios gardent leurs références ERP
    (synchronisation des relevés) mais ne peuvent plus écraser les objets ERP."""
    for autre in session.scalars(
        select(Scenario).where(Scenario.terrain_id == scenario.terrain_id, Scenario.est_reference)
    ):
        autre.est_reference = False
    scenario.est_reference = True
    session.flush()
    return scenario


def modifier_scenario(session: Session, scenario: Scenario, data: ScenarioUpdate) -> Scenario:
    if data.nom is not None:
        scenario.nom = data.nom.strip()
    if data.description is not None:
        scenario.description = data.description.strip() or None
    session.flush()
    return scenario


def lister_scenarios(session: Session, terrain_id: int) -> list[Scenario]:
    obtenir_terrain(session, terrain_id)
    return list(
        session.scalars(
            select(Scenario).where(Scenario.terrain_id == terrain_id).order_by(Scenario.id)
        )
    )


def obtenir_scenario(session: Session, scenario_id: int) -> Scenario:
    scenario = session.get(Scenario, scenario_id)
    if scenario is None:
        raise IntrouvableError(f"Scénario {scenario_id} introuvable")
    return scenario


def elements_du_scenario(session: Session, scenario: Scenario) -> list[Element]:
    """Éléments du scénario + éléments préexistants (CMP) hérités du Terrain,
    sans duplication (spec 9)."""
    propres = session.scalars(
        select(Element).where(Element.scenario_id == scenario.id).order_by(Element.id)
    ).all()
    herites = session.scalars(
        select(Element).where(Element.terrain_id == scenario.terrain_id).order_by(Element.id)
    ).all()
    return [*herites, *propres]


def nb_signalements_en_attente(session: Session, scenario_id: int) -> int:
    return len(
        session.scalars(
            select(Signalement).where(
                Signalement.scenario_id == scenario_id, Signalement.statut == "en_attente"
            )
        ).all()
    )


def dupliquer_scenario(
    session: Session, scenario_id: int, nom: str, owner_id: int | None = None
) -> Scenario:
    """Duplication ponctuelle (spec 12.15) : copie l'état courant, sans historique
    (unique stade esquisse), sans rendements, sans notation. Les références ERP
    sont conservées : la variante reste liée aux mêmes objets réels (ex. guildes
    implantées suivies par PermaGuild) et reçoit leurs relevés ; elle n'est pas
    le scénario de référence, donc jamais exportée vers l'ERP (pas d'écrasement
    des objets du scénario de référence). Le duplicata appartient au duplicateur."""
    original = obtenir_scenario(session, scenario_id)
    copie = Scenario(terrain_id=original.terrain_id, nom=nom, owner_id=owner_id)
    session.add(copie)
    session.flush()

    correspondance: dict[int, int] = {}
    originaux = session.scalars(
        select(Element).where(Element.scenario_id == scenario_id).order_by(Element.id)
    ).all()
    for element in originaux:
        clone = Element(
            scenario_id=copie.id,
            type_catalogue=element.type_catalogue,
            categorie_erp=element.categorie_erp,
            primitive_geometrique=element.primitive_geometrique,
            geometrie=dict(element.geometrie),
            attributs=dict(element.attributs or {}),
            nom=element.nom,
            description=element.description,
            visible=element.visible,
            # Même objet réel, même identité : chaque scénario peut ensuite
            # être synchronisé avec l'écosystème ou la source de relevé.
            reference_externe=element.reference_externe,
            source_externe=element.source_externe,
            id_source_externe=element.id_source_externe,
            coords_gps_source=element.coords_gps_source,
            reference_produit=element.reference_produit,
            references_competences=list(element.references_competences or []),
            couleur=element.couleur,
            texture=element.texture,
            texture_secondaire=element.texture_secondaire,
            couleur_secondaire=element.couleur_secondaire,
            # Lien vers l'élément source, pour le diff variante ↔ principal du rapport.
            origine_id=element.id,
        )
        session.add(clone)
        session.flush()
        correspondance[element.id] = clone.id

    # Réécrit les références internes (parent, zones) vers les clones.
    for element in originaux:
        clone = session.get(Element, correspondance[element.id])
        if element.parent_id in correspondance:
            clone.parent_id = correspondance[element.parent_id]
        if element.zone_permacole_id in correspondance:
            clone.zone_permacole_id = correspondance[element.zone_permacole_id]
        clone.zones_fonctionnelles_ids = [
            correspondance[zid]
            for zid in (element.zones_fonctionnelles_ids or [])
            if zid in correspondance
        ]

    for flux in original.flux:
        if flux.source_id in correspondance or flux.destination_id in correspondance:
            session.add(
                type(flux)(
                    scenario_id=copie.id,
                    type_flux_id=flux.type_flux_id,
                    type_flux_libre=flux.type_flux_libre,
                    source_id=correspondance.get(flux.source_id, flux.source_id),
                    destination_id=correspondance.get(flux.destination_id, flux.destination_id),
                    chemin_id=correspondance.get(flux.chemin_id) if flux.chemin_id else None,
                    quantite_valeur=flux.quantite_valeur,
                    quantite_unite=flux.quantite_unite,
                    frequence_valeur=flux.frequence_valeur,
                    frequence_periode=flux.frequence_periode,
                    temps_travail_valeur=flux.temps_travail_valeur,
                    temps_travail_periode=flux.temps_travail_periode,
                )
            )

    # Copie des perspectives personnalisées (ids d'éléments remappés vers les clones).
    for perspective in original.perspectives:
        session.add(
            Perspective(
                scenario_id=copie.id,
                nom=perspective.nom,
                element_ids=[
                    correspondance[i] for i in (perspective.element_ids or []) if i in correspondance
                ],
            )
        )

    # Copie des annotations (element_id remappé ; conservé tel quel pour un CMP partagé).
    for annotation in original.annotations:
        session.add(
            Annotation(
                scenario_id=copie.id,
                element_id=correspondance.get(annotation.element_id, annotation.element_id),
                texte=annotation.texte,
                offset_x=annotation.offset_x,
                offset_y=annotation.offset_y,
                visible=annotation.visible,
            )
        )
    session.flush()
    return copie
