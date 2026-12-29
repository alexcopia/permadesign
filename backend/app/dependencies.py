import os
from functools import lru_cache

from fastapi import Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from .adapters.altimetrie_ign import AltimetrieIgnAdapter
from .adapters.altimetrie_mock import AltimetrieMock
from .adapters.climat_mock import ClimatMock
from .adapters.erp_http import ClientErp, LivraisonErpHttp, ReferentielGuildesErp, RessourcesErpAbsentes
from .adapters.evaluation_mock import EvaluationServiceMock
from .adapters.lieu_permaguild import ClimatPermaGuild, LieuxPermaGuild, PedologiePermaGuild
from .adapters.livraison_erp_mock import LivraisonErpMock
from .adapters.ressources_erp_mock import RessourcesErpMock
from .adapters.import_permaguild_mock import PermaguildImportMock
from .adapters.nominatim import NominatimGeocodingAdapter
from .adapters.pedologie_mock import PedologieMock
from .adapters.referentiel_guildes_mock import ReferentielGuildesMock
from .adapters.rendement_mock import RendementServiceMock
from .ports.altimetrie import AltimetriePort
from .ports.climat import ClimatPort
from .ports.evaluation import EvaluationServicePort
from .ports.livraison_erp import LivraisonErpPort
from .ports.ressources_erp import RessourcesErpPort
from .ports.geocoding import GeocodingPort
from .ports.import_permaguild import PermaguildImportPort
from .ports.pedologie import PedologiePort
from .ports.referentiel_guildes import ReferentielGuildesPort
from .ports.rendement import RendementPort
from .db import SESSION
from .models import Annotation, Commentaire, Element, ElementSupprime, Flux, Perspective, Scenario, Signalement, Terrain, User
from .services import acces, permissions, securite, verrou
from .services.erreurs import IntrouvableError


# --- Authentification ---------------------------------------------------------

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=True)


def get_current_user(
    request: Request, token: str = Depends(oauth2_scheme), session: Session = SESSION
) -> User:
    if token.startswith(acces.PREFIXE):
        return _visiteur(request, token, session)
    jeton = securite.decoder_token(token)
    user = session.get(User, jeton.user_id) if jeton is not None else None
    # Version dépassée : jeton révoqué (mot de passe changé depuis).
    if user is None or jeton.version != user.version_jeton:
        raise HTTPException(
            status_code=401, detail="Non authentifié", headers={"WWW-Authenticate": "Bearer"}
        )
    return user


def _visiteur(request: Request, jeton: str, session: Session) -> User:
    version = acces.version_ouverte(session, jeton)
    if version is None:
        raise HTTPException(status_code=401, detail="Ce lien n'est plus valable")
    if not acces.autorise(version, request.method, request.scope["route"].path, request.path_params):
        raise HTTPException(status_code=403, detail="Ce lien ouvre seulement le design partagé")
    return acces.visiteur(version)


# --- Gardes de permission sur un scénario ------------------------------------
# S'appuient sur le fait que FastAPI relie le paramètre `scenario_id: int` au
# paramètre de chemin de la route. Renvoient le scénario pour réutilisation.

def _charger_scenario(session: Session, scenario_id: int) -> Scenario:
    scenario = session.get(Scenario, scenario_id)
    if scenario is None:
        raise IntrouvableError(f"Scénario {scenario_id} introuvable")
    return scenario


def _exiger_verrou(scenario: Scenario, user: User) -> None:
    if not verrou.detient(scenario, user):
        raise HTTPException(status_code=409, detail="Un autre utilisateur édite ce scénario")


def _exiger_edition(session: Session, scenario: Scenario, user: User) -> None:
    if not permissions.peut_editer(session, scenario, user):
        raise HTTPException(status_code=403, detail="Édition non autorisée")
    _exiger_verrou(scenario, user)


def exiger_lecture_scenario(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Scenario:
    scenario = _charger_scenario(session, scenario_id)
    if not permissions.peut_lire(session, scenario, user):
        raise HTTPException(status_code=403, detail="Accès au scénario refusé")
    return scenario


def exiger_role_editeur_scenario(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Scenario:
    """Rôle éditeur (owner/editor) SANS exiger le verrou : actions ponctuelles
    (notation, version, livraison) et acquisition du verrou lui-même."""
    scenario = _charger_scenario(session, scenario_id)
    if not permissions.peut_editer(session, scenario, user):
        raise HTTPException(status_code=403, detail="Édition non autorisée")
    return scenario


def exiger_editeur_scenario(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Scenario:
    """Rôle éditeur ET détention du verrou : mutations structurelles du design."""
    scenario = _charger_scenario(session, scenario_id)
    _exiger_edition(session, scenario, user)
    return scenario


def exiger_proprietaire_scenario(
    scenario_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Scenario:
    scenario = _charger_scenario(session, scenario_id)
    if not permissions.est_proprietaire(session, scenario, user):
        raise HTTPException(status_code=403, detail="Réservé au propriétaire")
    return scenario


# --- Gardes d'édition via l'id d'un enfant (résolution vers le scénario) -------

def _exiger_edition_via_scenario_id(session: Session, scenario_id: int, user: User) -> None:
    _exiger_edition(session, _charger_scenario(session, scenario_id), user)


def _exiger_edition_element(session: Session, element: Element | ElementSupprime, user: User) -> None:
    if element.scenario_id is not None:
        _exiger_edition_via_scenario_id(session, element.scenario_id, user)
    elif element.terrain_id is not None:
        terrain = session.get(Terrain, element.terrain_id)
        if terrain is None or not permissions.peut_editer_terrain(session, terrain, user):
            raise HTTPException(status_code=403, detail="Édition du terrain non autorisée")
    else:
        raise HTTPException(status_code=403, detail="Élément sans scénario ni terrain")


def exiger_lecture_via_element(
    element_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Element:
    """Lecture d'un élément : celle de son scénario, ou de son terrain (CMP)."""
    element = session.get(Element, element_id)
    if element is None:
        raise IntrouvableError(f"Élément {element_id} introuvable")
    if element.scenario is not None:
        lisible = permissions.peut_lire(session, element.scenario, user)
    else:
        lisible = element.terrain is not None and permissions.terrain_visible(
            session, element.terrain, user
        )
    if not lisible:
        raise HTTPException(status_code=403, detail="Accès à l'élément refusé")
    return element


def exiger_editeur_via_element(
    element_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Element:
    element = session.get(Element, element_id)
    if element is None:
        raise IntrouvableError(f"Élément {element_id} introuvable")
    _exiger_edition_element(session, element, user)
    return element


def exiger_editeur_via_element_supprime(
    element_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> ElementSupprime:
    """Restaurer un élément exige les mêmes droits que le supprimer."""
    supprime = session.get(ElementSupprime, element_id)
    if supprime is None:
        raise IntrouvableError(f"Élément {element_id} introuvable parmi les éléments supprimés")
    _exiger_edition_element(session, supprime, user)
    return supprime


def exiger_editeur_via_flux(
    flux_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Flux:
    flux = session.get(Flux, flux_id)
    if flux is None:
        raise IntrouvableError(f"Flux {flux_id} introuvable")
    _exiger_edition_via_scenario_id(session, flux.scenario_id, user)
    return flux


def exiger_editeur_via_annotation(
    annotation_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Annotation:
    annotation = session.get(Annotation, annotation_id)
    if annotation is None:
        raise IntrouvableError(f"Annotation {annotation_id} introuvable")
    _exiger_edition_via_scenario_id(session, annotation.scenario_id, user)
    return annotation


def exiger_editeur_via_perspective(
    perspective_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Perspective:
    perspective = session.get(Perspective, perspective_id)
    if perspective is None:
        raise IntrouvableError(f"Perspective {perspective_id} introuvable")
    _exiger_edition_via_scenario_id(session, perspective.scenario_id, user)
    return perspective


def exiger_editeur_via_signalement(
    signalement_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Signalement:
    signalement = session.get(Signalement, signalement_id)
    if signalement is None:
        raise IntrouvableError(f"Signalement {signalement_id} introuvable")
    _exiger_edition_via_scenario_id(session, signalement.scenario_id, user)
    return signalement


@lru_cache
def get_geocoding_port() -> GeocodingPort:
    return NominatimGeocodingAdapter()


@lru_cache
def get_evaluation_port() -> EvaluationServicePort:
    return EvaluationServiceMock()


@lru_cache
def get_rendement_port() -> RendementPort:
    return RendementServiceMock()


@lru_cache
def _client_erp() -> ClientErp | None:
    url = os.environ.get("PERMADESIGN_ERP_URL")
    if not url:
        return None
    return ClientErp(url, os.environ["PERMADESIGN_ERP_COMPTE"], os.environ["PERMADESIGN_ERP_MOT_DE_PASSE"])


def exiger_designer(user: User = Depends(get_current_user)) -> User:
    if not user.est_designer:
        raise HTTPException(status_code=403, detail="Réservé aux designers")
    return user


def voit_guildes_privees(user: User) -> bool:
    """PermaDesign lit les guildes avec un seul compte de l'ERP (PERMADESIGN_ERP_COMPTE) :
    ses guildes privées ne sont montrées qu'au designer de même adresse."""
    compte = os.environ.get("PERMADESIGN_ERP_COMPTE", "").strip().lower()
    return user.est_designer and user.email.lower() == compte


@lru_cache
def get_referentiel_guildes_port() -> ReferentielGuildesPort:
    client = _client_erp()
    return ReferentielGuildesErp(client) if client else ReferentielGuildesMock()


@lru_cache
def get_livraison_erp_port() -> LivraisonErpPort:
    client = _client_erp()
    return LivraisonErpHttp(client) if client else LivraisonErpMock()


@lru_cache
def get_ressources_erp_port() -> RessourcesErpPort:
    return RessourcesErpAbsentes() if _client_erp() else RessourcesErpMock()


@lru_cache
def get_import_permaguild_port() -> PermaguildImportPort:
    return PermaguildImportMock()


@lru_cache
def _lieux_permaguild() -> LieuxPermaGuild | None:
    # Conditions des lieux relues dans PermaGuild, avec un compte de service.
    url = os.environ.get("PERMADESIGN_PERMAGUILD_URL")
    if not url:
        return None
    return LieuxPermaGuild(
        url,
        os.environ["PERMADESIGN_PERMAGUILD_COMPTE"],
        os.environ["PERMADESIGN_PERMAGUILD_MOT_DE_PASSE"],
        float(os.environ.get("PERMADESIGN_PERMAGUILD_RAYON_KM", "5")),
    )


@lru_cache
def get_climat_port() -> ClimatPort:
    lieux = _lieux_permaguild()
    return ClimatPermaGuild(lieux) if lieux else ClimatMock()


@lru_cache
def get_pedologie_port() -> PedologiePort:
    lieux = _lieux_permaguild()
    return PedologiePermaGuild(lieux) if lieux else PedologieMock()


@lru_cache
def get_altimetrie_port() -> AltimetriePort:
    # Relief réel IGN par défaut ; PERMADESIGN_ALTIMETRIE=mock pour travailler
    # hors ligne (et dans les tests).
    if os.environ.get("PERMADESIGN_ALTIMETRIE", "ign") == "mock":
        return AltimetrieMock()
    return AltimetrieIgnAdapter()


# --- Commentaires (hors conception : pas de verrou) ---------------------------

def _commentaire_et_scenario(session: Session, commentaire_id: int, user: User):
    commentaire = session.get(Commentaire, commentaire_id)
    if commentaire is None:
        raise IntrouvableError(f"Commentaire {commentaire_id} introuvable")
    scenario = _charger_scenario(session, commentaire.scenario_id)
    if not permissions.peut_lire(session, scenario, user):
        raise HTTPException(status_code=403, detail="Accès au scénario refusé")
    return commentaire, scenario


def exiger_designer_via_commentaire(
    commentaire_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Commentaire:
    """Marquer traité : designers du scénario (rôle éditeur), sans le stylo."""
    commentaire, scenario = _commentaire_et_scenario(session, commentaire_id, user)
    if not permissions.peut_editer(session, scenario, user):
        raise HTTPException(status_code=403, detail="Réservé aux designers du scénario")
    return commentaire


def exiger_auteur_ou_designer_via_commentaire(
    commentaire_id: int,
    session: Session = SESSION,
    user: User = Depends(get_current_user),
) -> Commentaire:
    """Supprimer : son auteur, ou un designer du scénario."""
    commentaire, scenario = _commentaire_et_scenario(session, commentaire_id, user)
    if commentaire.auteur_id != user.id and not permissions.peut_editer(session, scenario, user):
        raise HTTPException(status_code=403, detail="Réservé à l'auteur ou aux designers")
    return commentaire
