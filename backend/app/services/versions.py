"""Versions des scénarios : instantanés immuables, nommés et numérotés, et
dérivation d'un nouveau scénario à partir d'un autre (instantané d'office du
parent, base de la dérivation). Le suivi des évolutions d'un projet client
repose sur ces versions, et ce sont elles qu'on livre à l'ERP (livraison.py)."""

import hashlib
import json
import re
from datetime import date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Annotation, Element, Flux, Perspective, Scenario, VersionScenario
from .erreurs import IntrouvableError, ValidationMetierError
from . import elements as elements_service
from . import flux as flux_service
from .scenarios import dupliquer_scenario, obtenir_scenario

DESCRIPTION_INITIALE = "Scénario initial"


def _valeur(v):
    return v.isoformat() if isinstance(v, (datetime, date)) else v


def _ligne(objet) -> dict:
    """Toutes les colonnes d'un objet ORM (instantané complet, sans sélection)."""
    return {c.key: _valeur(getattr(objet, c.key)) for c in objet.__mapper__.column_attrs}


def etat_complet(session: Session, scenario: Scenario) -> dict:
    """État complet et déterministe du scénario, éléments préexistants du
    terrain compris (contexte de la conception)."""

    def tous(modele, *criteres):
        return [_ligne(o) for o in session.scalars(select(modele).where(*criteres).order_by(modele.id))]

    return {
        "scenario": {
            "id": scenario.id,
            "nom": scenario.nom,
            "description": scenario.description,
            "terrain_id": scenario.terrain_id,
        },
        "elements": tous(Element, Element.scenario_id == scenario.id),
        "elements_terrain": tous(Element, Element.terrain_id == scenario.terrain_id),
        "flux": tous(Flux, Flux.scenario_id == scenario.id),
        "perspectives": tous(Perspective, Perspective.scenario_id == scenario.id),
        "annotations": tous(Annotation, Annotation.scenario_id == scenario.id),
    }


# Information reçue de l'ERP (spec 10.2) : hors conception, hors empreinte (une
# référence attribuée à la livraison ne « change » pas le scénario).
HORS_CONCEPTION = ("reference_externe",)


def _empreinte(contenu: dict) -> str:
    # Le nom et la description du scénario ne font pas l'état de la conception.
    conception = {
        cle: [
            {k: v for k, v in ligne.items() if k not in HORS_CONCEPTION} for ligne in lignes
        ]
        for cle, lignes in contenu.items()
        if cle != "scenario"
    }
    canon = json.dumps(conception, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(canon.encode()).hexdigest()


def proposer_version(scenario: Scenario) -> str:
    """Numéro suivant : 1.0, puis 1.1, 1.2… (ou entier suivant : 3 → 4)."""
    if not scenario.versions:
        return "1.0"
    pris = {v.version for v in scenario.versions}
    derniere = scenario.versions[-1].version
    m = re.fullmatch(r"(.*?)(\d+)", derniere)
    candidat = f"{m.group(1)}{int(m.group(2)) + 1}" if m else f"{len(pris) + 1}.0"
    while candidat in pris:
        m = re.fullmatch(r"(.*?)(\d+)", candidat)
        candidat = f"{m.group(1)}{int(m.group(2)) + 1}"
    return candidat


def creer_version(
    session: Session,
    scenario: Scenario,
    nom: str,
    version: str | None = None,
    description: str | None = None,
    origine: str = "manuelle",
    auteur_id: int | None = None,
) -> VersionScenario:
    session.flush()
    numero = (version or "").strip() or proposer_version(scenario)
    if any(v.version == numero for v in scenario.versions):
        raise ValidationMetierError(
            f"La version {numero} existe déjà pour ce scénario ; {proposer_version(scenario)} est libre"
        )
    contenu = etat_complet(session, scenario)
    instantane = VersionScenario(
        scenario_id=scenario.id,
        version=numero,
        nom=nom.strip(),
        description=(description or "").strip() or None,
        origine=origine,
        contenu=contenu,
        empreinte=_empreinte(contenu),
        auteur_id=auteur_id,
    )
    session.add(instantane)
    session.flush()
    session.refresh(scenario, ["versions"])
    return instantane


def etat_identique(session: Session, scenario: Scenario, version: VersionScenario) -> bool:
    """Vrai si la conception n'a pas changé depuis cette version."""
    return version.empreinte == _empreinte(etat_complet(session, scenario))


def version_courante(session: Session, scenario: Scenario) -> VersionScenario | None:
    """Dernière version si l'état n'a pas changé depuis, sinon None."""
    if not scenario.versions:
        return None
    derniere = scenario.versions[-1]
    return derniere if derniere.empreinte == _empreinte(etat_complet(session, scenario)) else None


def libelle_origine(version: VersionScenario) -> str:
    return f"Dérivé de « {version.scenario.nom} » v{version.version}"


def deriver_scenario(
    session: Session,
    parent_id: int,
    nom: str,
    description: str | None = None,
    owner_id: int | None = None,
) -> Scenario:
    """Nouveau scénario à partir d'un autre : instantané immuable du parent (ou
    sa dernière version si rien n'a changé depuis), puis copie de son état."""
    parent = obtenir_scenario(session, parent_id)
    base = version_courante(session, parent) or creer_version(
        session,
        parent,
        nom=f"Base de « {nom.strip()} »",
        origine="derivation",
        auteur_id=owner_id,
    )
    copie = dupliquer_scenario(session, parent_id, nom.strip(), owner_id=owner_id)
    copie.version_origine_id = base.id
    copie.description = (description or "").strip() or libelle_origine(base)
    session.flush()
    return copie


def lister_versions(session: Session, scenario_id: int) -> list[VersionScenario]:
    return list(
        session.scalars(
            select(VersionScenario)
            .where(VersionScenario.scenario_id == scenario_id)
            .order_by(VersionScenario.id)
        )
    )


def obtenir_version(session: Session, scenario_id: int, version_id: int) -> VersionScenario:
    version = session.get(VersionScenario, version_id)
    if version is None or version.scenario_id != scenario_id:
        raise IntrouvableError(f"Version {version_id} introuvable")
    return version


def _objets(modele, lignes: list[dict]) -> list:
    """Objets ORM **transitoires** (jamais ajoutés à la session) reconstitués
    depuis un instantané, pour réutiliser les sérialiseurs habituels."""
    colonnes = {c.key: c for c in modele.__mapper__.column_attrs}
    objets = []
    for ligne in lignes:
        valeurs = {}
        for cle, valeur in ligne.items():
            if cle not in colonnes:
                continue  # colonne disparue depuis l'instantané
            type_ = colonnes[cle].columns[0].type
            if isinstance(valeur, str) and getattr(type_, "python_type", None) is datetime:
                valeur = datetime.fromisoformat(valeur)
            valeurs[cle] = valeur
        objets.append(modele(**valeurs))
    return objets


def scenario_depuis_version(session: Session, version: VersionScenario, version_out: dict) -> dict:
    """Détail du scénario tel qu'il était à cette version (lecture seule) :
    même forme que GET /scenarios/{id}, sans habilitation d'écriture."""
    contenu = version.contenu
    scenario = version.scenario
    elements = _objets(Element, contenu.get("elements_terrain", []) + contenu.get("elements", []))
    par_id = {e.id: e for e in elements}
    taille = scenario.terrain.taille_cellule_m
    existants = set(par_id)
    perspectives = [
        {**p, "element_ids": [i for i in (p.get("element_ids") or []) if i in existants]}
        for p in contenu.get("perspectives", [])
    ]
    return {
        "id": scenario.id,
        "terrain_id": scenario.terrain_id,
        "nom": contenu["scenario"]["nom"],
        "description": contenu["scenario"].get("description"),
        "modele_evaluation": scenario.modele_evaluation,
        "version_evaluation": scenario.version_evaluation,
        "owner_id": scenario.owner_id,
        "visibilite": scenario.visibilite,
        "est_reference": scenario.est_reference,
        "version_origine": scenario.version_origine,
        "derniere_version": scenario.derniere_version,
        "elements": [elements_service.serialiser(e) for e in elements],
        "flux": [
            flux_service.serialiser(session, f, taille, trouver=par_id.get)
            for f in _objets(Flux, contenu.get("flux", []))
        ],
        "perspectives": perspectives,
        "annotations": contenu.get("annotations", []),
        "nb_signalements_en_attente": 0,
        "mon_role": "viewer",
        "proprietaire": scenario.owner.nom if scenario.owner else None,
        "editeur_actif": None,
        "je_suis_editeur": False,
        "version_consultee": version_out,
    }
