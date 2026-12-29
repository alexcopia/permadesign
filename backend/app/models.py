from datetime import datetime, timezone
from typing import ClassVar

from sqlalchemy import (
    DDL,
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    UniqueConstraint,
    event,
    select,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship

from .services.codes import proposer_code


def maintenant() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    """Compte utilisateur (login/mot de passe pour le prototype ; OIDC à terme)."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String, unique=True, index=True)
    mot_de_passe_hash: Mapped[str] = mapped_column(String)
    nom: Mapped[str] = mapped_column(String)
    # Préférences utilisateur (ex. {unites, langue}).
    parametres: Mapped[dict] = mapped_column(JSON, default=dict)
    # Inscrite dans chaque jeton émis ; incrémentée au changement de mot de passe,
    # ce qui révoque les jetons antérieurs.
    version_jeton: Mapped[int] = mapped_column(Integer, default=0, server_default="0")
    # Peut exporter vers l'ERP. Accordé par un administrateur (`python -m app.designers`),
    # jamais par le compte lui-même : l'ERP lui ouvre les habitats du compte de même adresse.
    est_designer: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    # Visiteur venu par un lien de lecture (services/acces.py) : le seul scénario qu'il
    # peut lire. Jamais enregistré.
    scenario_ouvert: ClassVar[int | None] = None


class Terrain(Base):
    __tablename__ = "terrains"

    id: Mapped[int] = mapped_column(primary_key=True)
    nom: Mapped[str] = mapped_column(String)
    # Code court unique (trigramme / quadrigramme, ex. « TLOD »), pour désigner
    # le terrain de façon concise (fil d'Ariane, ERP). Proposé d'après le nom
    # s'il n'est pas fourni (voir _attribuer_codes).
    code: Mapped[str] = mapped_column(String, unique=True, index=True)
    ancrage_lat: Mapped[float] = mapped_column(Float)
    ancrage_lon: Mapped[float] = mapped_column(Float)
    taille_cellule_m: Mapped[float] = mapped_column(Float, default=0.4)
    # Rotation grille -> nord géographique, en degrés (transformation grille/GPS).
    rotation_deg: Mapped[float] = mapped_column(Float, default=0.0)
    # Contour de la parcelle en coordonnées de grille (list de [x, y]), issu du
    # polygone tracé sur la carte. Null = terrain sans emprise (grille carrée).
    contour: Mapped[list | None] = mapped_column(JSON, nullable=True)
    # 'terrain', ou 'territoire' (domaine, commune) : une carte où des terrains sont
    # intégrés comme éléments (services/territoires.py).
    echelle: Mapped[str] = mapped_column(String, default="terrain", server_default="terrain")
    # Propriétaire (nullable : données pré-auth / seed). Cascade métier gérée
    # au niveau applicatif (pas de FK cascade pour éviter la suppression de user).
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

    owner: Mapped["User | None"] = relationship(foreign_keys=[owner_id])
    scenarios: Mapped[list["Scenario"]] = relationship(
        back_populates="terrain", cascade="all, delete-orphan"
    )
    # Éléments préexistants (CMP) portés par le Terrain, hérités par tous ses scénarios.
    elements: Mapped[list["Element"]] = relationship(
        back_populates="terrain", cascade="all, delete-orphan"
    )
    elements_supprimes: Mapped[list["ElementSupprime"]] = relationship(cascade="all, delete-orphan")
    # Modèle numérique de terrain importé (relief réel), un au plus par terrain.
    mnt: Mapped["MntTerrain | None"] = relationship(
        back_populates="terrain", cascade="all, delete-orphan", uselist=False
    )
    # Climat et pédologie mis en cache (spec 11.4), estimés ou saisis à la main.
    caracterisations: Mapped[list["CaracterisationTerrain"]] = relationship(
        cascade="all, delete-orphan"
    )


class CaracterisationTerrain(Base):
    """Donnée de référence du terrain entier (climat, pédologie), mise en cache
    plutôt que redéduite à chaque appel (spec 11.4). Une estimation du
    fournisseur est refaite si l'ancrage ou le relief change (empreinte) ; une
    saisie manuelle prime et n'est jamais écrasée."""

    __tablename__ = "caracterisations_terrain"

    terrain_id: Mapped[int] = mapped_column(
        ForeignKey("terrains.id", ondelete="CASCADE"), primary_key=True
    )
    nature: Mapped[str] = mapped_column(String, primary_key=True)  # climat | pedologie | precipitations
    valeurs: Mapped[dict] = mapped_column(JSON)
    origine: Mapped[str] = mapped_column(String, default="estimation")  # estimation | manuel
    source: Mapped[str] = mapped_column(String)
    # Entrées de l'estimation (ancrage, altitude) ; nulle pour une saisie.
    empreinte: Mapped[str | None] = mapped_column(String, nullable=True)
    maj_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


@event.listens_for(Session, "before_flush")
def _attribuer_codes(session: Session, _contexte, _instances) -> None:
    """Attribue un code libre aux terrains créés sans code (seed, tests, API)."""
    nouveaux = [o for o in session.new if isinstance(o, Terrain) and not o.code]
    if not nouveaux:
        return
    with session.no_autoflush:
        pris = set(session.scalars(select(Terrain.code)).all())
    pris |= {o.code for o in session.new if isinstance(o, Terrain) and o.code}
    for terrain in nouveaux:
        terrain.code = proposer_code(terrain.nom, pris)
        pris.add(terrain.code)


class MntTerrain(Base):
    """Modèle numérique de terrain (altitudes du sol nu) d'un Terrain.

    Grille régulière dans le repère **local** du terrain (mètres est/nord depuis
    l'ancrage, voir services/reperes.py) : indépendante de la taille de cellule et
    de la rotation de la grille de conception. Le nœud (i, j) est situé à
    est = origine_est_m + j·pas_m, nord = origine_nord_m − i·pas_m (ligne 0 au
    nord). `altitudes` : float32 little-endian, nb_lignes × nb_colonnes, en mètres.
    """

    __tablename__ = "mnt_terrains"

    terrain_id: Mapped[int] = mapped_column(
        ForeignKey("terrains.id", ondelete="CASCADE"), primary_key=True
    )
    # Jeu de données : lidar_hd | rge_alti | mixte (LiDAR complété) | mock.
    source: Mapped[str] = mapped_column(String)
    pas_m: Mapped[float] = mapped_column(Float)
    origine_est_m: Mapped[float] = mapped_column(Float)
    origine_nord_m: Mapped[float] = mapped_column(Float)
    nb_colonnes: Mapped[int] = mapped_column(Integer)
    nb_lignes: Mapped[int] = mapped_column(Integer)
    altitudes: Mapped[bytes] = mapped_column(LargeBinary)
    alt_min: Mapped[float] = mapped_column(Float)
    alt_max: Mapped[float] = mapped_column(Float)
    importe_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    terrain: Mapped["Terrain"] = relationship(back_populates="mnt")


class Scenario(Base):
    __tablename__ = "scenarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    terrain_id: Mapped[int] = mapped_column(ForeignKey("terrains.id"))
    nom: Mapped[str] = mapped_column(String)
    # Épinglage du modèle d'évaluation (fixé à la première évaluation, pas de bascule auto).
    modele_evaluation: Mapped[str | None] = mapped_column(String, nullable=True)
    version_evaluation: Mapped[str | None] = mapped_column(String, nullable=True)

    # Habilitation (centrée sur le scénario).
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    visibilite: Mapped[str] = mapped_column(String, default="prive")  # prive | public
    # Verrou d'édition : éditeur actif courant + dernier battement (heartbeat).
    editeur_actif_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    verrou_battement: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Dernière mise à jour appliquée par une source externe (ex. PermaGuild),
    # même pendant l'édition d'un designer : signalée aux clients connectés.
    maj_externe_le: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    maj_externe_resume: Mapped[str | None] = mapped_column(String, nullable=True)
    # Scénario de référence du terrain (un seul) : simple repère de travail,
    # proposé par défaut. Tout scénario peut être livré à l'ERP (spec 10.3).
    est_reference: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    # Empreinte des entrées du modelé du terrain (ouvrages + MNT) au dernier
    # calcul : recalcul seulement si elle change (services/modele_terrain.py).
    empreinte_modele: Mapped[str | None] = mapped_column(String, nullable=True)
    # Courte description (par défaut : scénario initial, ou dérivé de tel scénario).
    description: Mapped[str | None] = mapped_column(String, nullable=True)
    # Version (instantané immuable) du scénario parent dont celui-ci est dérivé ;
    # null = scénario initial (parti du terrain vide).
    version_origine_id: Mapped[int | None] = mapped_column(
        ForeignKey("versions_scenario.id", ondelete="SET NULL", use_alter=True), nullable=True
    )

    owner: Mapped["User | None"] = relationship(foreign_keys=[owner_id])
    editeur_actif: Mapped["User | None"] = relationship(foreign_keys=[editeur_actif_id])
    partages: Mapped[list["PartageScenario"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    terrain: Mapped[Terrain] = relationship(back_populates="scenarios")
    version_origine: Mapped["VersionScenario | None"] = relationship(foreign_keys=[version_origine_id])
    versions: Mapped[list["VersionScenario"]] = relationship(
        back_populates="scenario",
        cascade="all, delete-orphan",
        foreign_keys="VersionScenario.scenario_id",
        order_by="VersionScenario.id",
    )
    elements: Mapped[list["Element"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    elements_supprimes: Mapped[list["ElementSupprime"]] = relationship(cascade="all, delete-orphan")
    flux: Mapped[list["Flux"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    signalements: Mapped[list["Signalement"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    notations: Mapped[list["Notation"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    perspectives: Mapped[list["Perspective"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    annotations: Mapped[list["Annotation"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    commentaires: Mapped[list["Commentaire"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )
    jetons_integration: Mapped[list["JetonIntegration"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )


    @property
    def derniere_version(self) -> str | None:
        """Libellé de la dernière version enregistrée (ex. « 1.2 »)."""
        return self.versions[-1].version if self.versions else None


class VersionScenario(Base):
    """Version d'un scénario : instantané **immuable** de son état complet
    (éléments, flux, perspectives, annotations, éléments préexistants du
    terrain), nommé et numéroté. Prise à la demande, ou d'office quand on dérive
    un nouveau scénario (base de la dérivation). Jamais modifiée ni supprimée
    (sauf avec son scénario)."""

    __tablename__ = "versions_scenario"
    __table_args__ = (UniqueConstraint("scenario_id", "version", name="uq_version_scenario"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"), index=True
    )
    version: Mapped[str] = mapped_column(String)  # ex. « 1.0 », « 2.3 »
    nom: Mapped[str] = mapped_column(String)
    description: Mapped[str | None] = mapped_column(String, nullable=True)
    # manuelle | derivation (prise d'office à la création d'un scénario dérivé)
    # | livraison (prise d'office pour une livraison à l'ERP) | export_erp
    # (ancien export par comparaison, avant les livraisons)
    origine: Mapped[str] = mapped_column(String, default="manuelle")
    contenu: Mapped[dict] = mapped_column(JSON)
    # Empreinte du contenu : repère un état inchangé depuis une version.
    empreinte: Mapped[str] = mapped_column(String)
    auteur_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    scenario: Mapped["Scenario"] = relationship(back_populates="versions", foreign_keys=[scenario_id])
    auteur: Mapped["User | None"] = relationship(foreign_keys=[auteur_id])
    livraisons: Mapped[list["LivraisonVersion"]] = relationship(
        back_populates="version", order_by="LivraisonVersion.id"
    )


class LivraisonVersion(Base):
    """Livraison d'une version à l'ERP (spec 10.3) : trace de la publication
    d'un livrable. Information reçue de l'ERP, hors conception : la version
    elle-même reste immuable."""

    __tablename__ = "livraisons_version"

    id: Mapped[int] = mapped_column(primary_key=True)
    version_id: Mapped[int] = mapped_column(
        ForeignKey("versions_scenario.id", ondelete="CASCADE"), index=True
    )
    # Identifiant du livrable et habitat tels que fournis par l'ERP.
    livrable_id: Mapped[str | None] = mapped_column(String, nullable=True)
    habitat_id: Mapped[str | None] = mapped_column(String, nullable=True)
    habitat_libelle: Mapped[str] = mapped_column(String)
    indice: Mapped[str | None] = mapped_column(String, nullable=True)
    # SHA-256 du jeton du lien confié à l'ERP, qui ouvre cette version en lecture.
    empreinte_acces: Mapped[str | None] = mapped_column(String, nullable=True, unique=True, index=True)
    auteur_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    livre_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    version: Mapped[VersionScenario] = relationship(back_populates="livraisons")
    auteur: Mapped["User | None"] = relationship(foreign_keys=[auteur_id])


@event.listens_for(VersionScenario, "before_update")
def _version_immuable(_mapper, _connexion, version: VersionScenario) -> None:
    raise ValueError(f"La version {version.version} est immuable")


# Immuabilité garantie par la base elle-même (y compris en SQL direct) : toute
# modification ou suppression d'une version est refusée. Mêmes triggers dans la
# migration 0009 ; ici pour les bases créées par create_all (tests).
TRIGGERS_VERSIONS_IMMUABLES = [
    "CREATE TRIGGER versions_scenario_sans_modification BEFORE UPDATE ON versions_scenario "
    "BEGIN SELECT RAISE(ABORT, 'Version de scénario immuable : modification refusée'); END",
    "CREATE TRIGGER versions_scenario_sans_suppression BEFORE DELETE ON versions_scenario "
    "BEGIN SELECT RAISE(ABORT, 'Version de scénario immuable : suppression refusée'); END",
]
for _sql in TRIGGERS_VERSIONS_IMMUABLES:
    event.listen(VersionScenario.__table__, "after_create", DDL(_sql).execute_if(dialect="sqlite"))


class JetonIntegration(Base):
    """Jeton d'une application externe (ex. PermaGuild) autorisée à synchroniser
    un scénario (import idempotent), sans compte utilisateur ni verrou
    d'édition. Seule l'empreinte SHA-256 est stockée ; le jeton en clair n'est
    montré qu'une fois, à la création. Révocation = suppression."""

    __tablename__ = "jetons_integration"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"))
    nom: Mapped[str] = mapped_column(String)
    empreinte: Mapped[str] = mapped_column(String, unique=True)
    prefixe: Mapped[str] = mapped_column(String)  # début du jeton, pour l'identifier
    cree_par_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)
    dernier_usage_le: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    scenario: Mapped["Scenario"] = relationship(back_populates="jetons_integration")


class PartageScenario(Base):
    """Partage d'un scénario avec un utilisateur précis, en lecture ou édition."""

    __tablename__ = "partages_scenario"
    __table_args__ = (
        UniqueConstraint("scenario_id", "user_id", name="uq_partage_scenario_user"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String)  # viewer | editor

    scenario: Mapped["Scenario"] = relationship(back_populates="partages")
    user: Mapped["User"] = relationship()


class CategorieMenu(Base):
    __tablename__ = "categories_menu"

    slug: Mapped[str] = mapped_column(String, primary_key=True)
    libelle: Mapped[str] = mapped_column(String)
    ordre: Mapped[int] = mapped_column(Integer, default=0)


class TypeCatalogue(Base):
    """Type du catalogue d'éléments. Édité en back-office/DB, pas dans l'UI (spec 12.13)."""

    __tablename__ = "types_catalogue"

    slug: Mapped[str] = mapped_column(String, primary_key=True)
    libelle: Mapped[str] = mapped_column(String)
    primitives: Mapped[list] = mapped_column(JSON)  # sous-ensemble de point/cercle/ellipse/polygone/ligne
    categorie_erp_defaut: Mapped[str] = mapped_column(String, default="GNR")
    cultivable: Mapped[bool] = mapped_column(Boolean, default=False)
    # 'permacole' | 'fonctionnelle' | 'sol' | 'terrain' | 'secteur' | 'pole' | null — les
    # zones sont des types de catalogue à part (trois dernières : territoires).
    est_zone: Mapped[str | None] = mapped_column(String, nullable=True)
    # Schéma des attributs spécifiques (liste de {cle, libelle, type, unite?, choix?, aides_choix?, referentiel?}).
    schema_attributs: Mapped[list] = mapped_column(JSON, default=list)
    # Icône = donnée de configuration : {couleur, couleur_contour, forme, pointille,
    # trame?, angle?, epaisseur?} (trois dernières : sémiologie des territoires).
    icone: Mapped[dict] = mapped_column(JSON, default=dict)
    pose_rectangulaire: Mapped[bool] = mapped_column(Boolean, default=False)
    # Entrée fixe de la barre d'outils (élément libre) / type masqué (groupe ELT).
    fixe_toolbar: Mapped[bool] = mapped_column(Boolean, default=False)
    masque_toolbar: Mapped[bool] = mapped_column(Boolean, default=False)
    # Liaison N-N vers les catégories de menu (liste de slugs).
    categories_menu: Mapped[list] = mapped_column(JSON, default=list)
    # Échelles où le type se pose : 'terrain', 'territoire'.
    echelles: Mapped[list] = mapped_column(
        JSON, default=lambda: ["terrain"], server_default='["terrain"]'
    )


class Element(Base):
    __tablename__ = "elements"
    # Identifiant jamais réattribué après une suppression : l'élément suivant
    # hériterait sinon des flux et commentaires du disparu, dont l'annulation
    # échouerait.
    __table_args__ = {"sqlite_autoincrement": True}

    id: Mapped[int] = mapped_column(primary_key=True)
    # Exactement l'un des deux : élément de scénario, ou élément du Terrain
    # (préexistant, CMP, ou zone de sol), commun à ses scénarios.
    scenario_id: Mapped[int | None] = mapped_column(ForeignKey("scenarios.id"), nullable=True)
    terrain_id: Mapped[int | None] = mapped_column(ForeignKey("terrains.id"), nullable=True)

    type_catalogue: Mapped[str] = mapped_column(ForeignKey("types_catalogue.slug"))
    categorie_erp: Mapped[str] = mapped_column(String, default="GNR")  # GLD|WRK|CMP|ELT|GNR
    primitive_geometrique: Mapped[str] = mapped_column(String)
    geometrie: Mapped[dict] = mapped_column(JSON)  # géométrie d'esquisse courante
    attributs: Mapped[dict] = mapped_column(JSON, default=dict)
    nom: Mapped[str | None] = mapped_column(String, nullable=True)
    description: Mapped[str | None] = mapped_column(String, nullable=True)

    parent_id: Mapped[int | None] = mapped_column(ForeignKey("elements.id"), nullable=True)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)

    # Élément source dont celui-ci est issu par duplication de scénario (variante).
    # Sert au diff variante ↔ principal du rapport. Simple id (pas de FK/cascade :
    # le scénario source peut évoluer indépendamment). None si créé de novo.
    origine_id: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # Apparence des formes surfaciques (polygone/cercle/ellipse) :
    # couleur propre (surcharge la couleur du type), et textures vectorielles
    # (slugs opaques côté back). La texture primaire prend `couleur` ; la
    # secondaire prend `couleur_secondaire` (ex. fruits).
    couleur: Mapped[str | None] = mapped_column(String, nullable=True)
    texture: Mapped[str | None] = mapped_column(String, nullable=True)
    texture_secondaire: Mapped[str | None] = mapped_column(String, nullable=True)
    couleur_secondaire: Mapped[str | None] = mapped_column(String, nullable=True)

    zone_permacole_id: Mapped[int | None] = mapped_column(ForeignKey("elements.id"), nullable=True)
    zones_fonctionnelles_ids: Mapped[list] = mapped_column(JSON, default=list)

    # Identité de l'objet dans l'écosystème ERP, typée « type_objet:id » (ex.
    # « guild_implantation:42 ») : partagée par l'ERP et PermaGuild, elle sert à
    # suivre l'élément d'une livraison à l'autre comme à synchroniser ses relevés
    # (spec 10.4). Attribuée par l'ERP à la première livraison ; conservée à la
    # duplication.
    reference_externe: Mapped[str | None] = mapped_column(String, nullable=True)
    reference_produit: Mapped[str | None] = mapped_column(String, nullable=True)
    references_competences: Mapped[list] = mapped_column(JSON, default=list)

    # Liaison à un objet d'une source HORS écosystème ERP (fichier de relevé
    # RTK, outil tiers) : nom de la source et identifiant de l'objet dans
    # celle-ci. Les objets de l'écosystème (ERP, PermaGuild) se lient par
    # reference_externe. Un réimport de la même source met à jour l'élément
    # lié au lieu d'en créer un autre.
    source_externe: Mapped[str | None] = mapped_column(String, nullable=True)
    id_source_externe: Mapped[str | None] = mapped_column(String, nullable=True)
    # Coordonnées GPS brutes du dernier import ([[lat, lon(, alt)], ...]) :
    # traçabilité et recalage si l'ancrage du terrain est déplacé.
    coords_gps_source: Mapped[list | None] = mapped_column(JSON, nullable=True)

    scenario: Mapped[Scenario | None] = relationship(
        back_populates="elements", foreign_keys=[scenario_id]
    )
    terrain: Mapped[Terrain | None] = relationship(
        back_populates="elements", foreign_keys=[terrain_id]
    )
    geometrie_snapshots: Mapped[list["GeometrieSnapshot"]] = relationship(
        back_populates="element", cascade="all, delete-orphan"
    )
    rendement_snapshots: Mapped[list["RendementSnapshot"]] = relationship(
        back_populates="element", cascade="all, delete-orphan"
    )
    # Modelé du terrain dû à l'ouvrage (mare, fossé, terrassement…), calculé.
    modele_terrain: Mapped["ModeleTerrainElement | None"] = relationship(
        back_populates="element", cascade="all, delete-orphan", uselist=False
    )


Index(
    "ix_elements_liaison_source",
    Element.scenario_id,
    Element.source_externe,
    Element.id_source_externe,
)


class ElementSupprime(Base):
    """État complet d'un élément supprimé, gardé un temps pour l'annulation :
    `contenu` = {element, geometrie_snapshots, rendement_snapshots, enfants_ids}
    (services/elements.py). Ni conception, ni historique : hors des versions."""

    __tablename__ = "elements_supprimes"

    element_id: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    # Même rattachement que l'élément : son scénario, ou le terrain (préexistant).
    scenario_id: Mapped[int | None] = mapped_column(
        ForeignKey("scenarios.id", ondelete="CASCADE"), nullable=True, index=True
    )
    terrain_id: Mapped[int | None] = mapped_column(
        ForeignKey("terrains.id", ondelete="CASCADE"), nullable=True, index=True
    )
    contenu: Mapped[dict] = mapped_column(JSON)
    supprime_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class ModeleTerrainElement(Base):
    """Modelé du terrain dû à un ouvrage d'un scénario : patch Δz (m) ajouté au
    MNT initial, qui n'est jamais modifié (préexistant, CMP). Grille locale
    est/nord comme MntTerrain (nœud (i, j) : est = origine_est_m + j·pas_m,
    nord = origine_nord_m − i·pas_m), au pas fin de l'ouvrage. Volumes en place
    (compactés, ceux du terrain), sans foisonnement. Donnée dérivée, recalculée
    quand les ouvrages ou le MNT changent (Scenario.empreinte_modele)."""

    __tablename__ = "modeles_terrain"

    element_id: Mapped[int] = mapped_column(
        ForeignKey("elements.id", ondelete="CASCADE"), primary_key=True
    )
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id", ondelete="CASCADE"), index=True)
    # Rang dans la composition (terrassements d'abord, puis creusements).
    ordre: Mapped[int] = mapped_column(Integer)
    pas_m: Mapped[float] = mapped_column(Float)
    origine_est_m: Mapped[float] = mapped_column(Float)
    origine_nord_m: Mapped[float] = mapped_column(Float)
    nb_colonnes: Mapped[int] = mapped_column(Integer)
    nb_lignes: Mapped[int] = mapped_column(Integer)
    deltas: Mapped[bytes] = mapped_column(LargeBinary)  # float32 LE, Δz en m, compressés (zlib)
    deblai_m3: Mapped[float] = mapped_column(Float)
    remblai_m3: Mapped[float] = mapped_column(Float)
    # Cote de plateforme retenue (terrassement : saisie ou d'équilibre).
    cote_cible_m: Mapped[float | None] = mapped_column(Float, nullable=True)
    calcule_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)
    # Réutilisation au recalcul suivant : empreinte de ce dont l'ouvrage dépend, et
    # de son patch, dont dépendent les suivants. Nulles : calculé avant qu'elles existent.
    empreinte_entrees: Mapped[str | None] = mapped_column(String, nullable=True)
    empreinte_patch: Mapped[str | None] = mapped_column(String, nullable=True)

    element: Mapped[Element] = relationship(back_populates="modele_terrain")


class GeometrieSnapshot(Base):
    """Historique de géométrie : stades esquisse / vérifié terrain, jamais écrasés (spec 6.2)."""

    __tablename__ = "geometrie_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    element_id: Mapped[int] = mapped_column(ForeignKey("elements.id"))
    stade: Mapped[str] = mapped_column(String)  # 'esquisse' | 'verifie_terrain'
    geometrie: Mapped[dict] = mapped_column(JSON)
    source: Mapped[str] = mapped_column(String, default="permadesign")
    # Relevé GPS brut ([[lat, lon(, alt)], ...]) quand la capture vient d'un
    # import géoréférencé ; la géométrie, elle, est en coordonnées de grille.
    coords_gps: Mapped[list | None] = mapped_column(JSON, nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    element: Mapped[Element] = relationship(back_populates="geometrie_snapshots")


class RendementSnapshot(Base):
    """Estimation de rendement horodatée, méthode tracée (spec 6.4)."""

    __tablename__ = "rendement_snapshots"

    id: Mapped[int] = mapped_column(primary_key=True)
    element_id: Mapped[int] = mapped_column(ForeignKey("elements.id"))
    valeur: Mapped[float] = mapped_column(Float)
    unite: Mapped[str] = mapped_column(String)
    methode: Mapped[str] = mapped_column(String)  # 'manuel' | 'api'
    parametres_utilises: Mapped[dict] = mapped_column(JSON, default=dict)
    projet_id_reference: Mapped[str | None] = mapped_column(String, nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    element: Mapped[Element] = relationship(back_populates="rendement_snapshots")


class TypeFlux(Base):
    __tablename__ = "types_flux"

    slug: Mapped[str] = mapped_column(String, primary_key=True)
    libelle: Mapped[str] = mapped_column(String)
    unite_defaut: Mapped[str | None] = mapped_column(String, nullable=True)


class Flux(Base):
    """Relation orientée d'échange entre deux éléments (spec 7)."""

    __tablename__ = "flux"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    type_flux_id: Mapped[str | None] = mapped_column(ForeignKey("types_flux.slug"), nullable=True)
    type_flux_libre: Mapped[str | None] = mapped_column(String, nullable=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("elements.id"))
    destination_id: Mapped[int] = mapped_column(ForeignKey("elements.id"))
    chemin_id: Mapped[int | None] = mapped_column(ForeignKey("elements.id"), nullable=True)
    quantite_valeur: Mapped[float | None] = mapped_column(Float, nullable=True)
    quantite_unite: Mapped[str | None] = mapped_column(String, nullable=True)
    frequence_valeur: Mapped[float | None] = mapped_column(Float, nullable=True)
    frequence_periode: Mapped[str | None] = mapped_column(String, nullable=True)
    temps_travail_valeur: Mapped[float | None] = mapped_column(Float, nullable=True)  # heures/période
    temps_travail_periode: Mapped[str | None] = mapped_column(String, nullable=True)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)

    scenario: Mapped[Scenario] = relationship(back_populates="flux")


class Signalement(Base):
    """Signalement de divergence, non bloquant (spec 12.6)."""

    __tablename__ = "signalements"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    element_id: Mapped[int | None] = mapped_column(ForeignKey("elements.id"), nullable=True)
    type: Mapped[str] = mapped_column(String)  # 'divergence_zone' | 'chevauchement_zones'
    message: Mapped[str] = mapped_column(String)
    proposition: Mapped[dict] = mapped_column(JSON, default=dict)
    statut: Mapped[str] = mapped_column(String, default="en_attente")  # en_attente|resolu|ignore
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    scenario: Mapped[Scenario] = relationship(back_populates="signalements")


class Perspective(Base):
    """Perspective personnalisée : groupe nommé d'éléments défini par l'utilisateur
    (les perspectives par défaut, elles, sont calculées côté client)."""

    __tablename__ = "perspectives"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    nom: Mapped[str] = mapped_column(String)
    element_ids: Mapped[list] = mapped_column(JSON, default=list)

    scenario: Mapped[Scenario] = relationship(back_populates="perspectives")


class Annotation(Base):
    """Note de texte (markdown) ancrée à un élément du design. La boîte de texte
    est positionnée par un décalage en coordonnées de grille depuis le point de
    référence de l'élément ; elle est rendue face à l'écran, jamais déformée."""

    __tablename__ = "annotations"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    element_id: Mapped[int] = mapped_column(ForeignKey("elements.id"))
    texte: Mapped[str] = mapped_column(String, default="")
    offset_x: Mapped[float] = mapped_column(Float, default=2.0)
    offset_y: Mapped[float] = mapped_column(Float, default=-2.0)
    visible: Mapped[bool] = mapped_column(Boolean, default=True)

    scenario: Mapped[Scenario] = relationship(back_populates="annotations")


class Commentaire(Base):
    """Commentaire d'un lecteur à l'intention des designers, sur un élément ou
    sur le scénario. Signé (auteur, date UTC). Ce n'est pas de la conception
    (à la différence des annotations) : posé sans le stylo, jamais dans une
    version, ni copié à la dérivation. Les designers le marquent traité."""

    __tablename__ = "commentaires"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"), index=True)
    # Élément visé (nul : commentaire sur le scénario). Pas de cascade : un
    # élément supprimé (puis éventuellement restauré) ne fait pas perdre l'avis.
    element_id: Mapped[int | None] = mapped_column(ForeignKey("elements.id"), nullable=True)
    texte: Mapped[str] = mapped_column(String)
    auteur_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    cree_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)
    traite: Mapped[bool] = mapped_column(Boolean, default=False)
    # Réponse : commentaire d'origine du fil (un seul niveau, comme dans les
    # discussions des réseaux sociaux ; nul pour un commentaire d'origine).
    parent_id: Mapped[int | None] = mapped_column(
        ForeignKey("commentaires.id"), nullable=True, index=True
    )

    scenario: Mapped[Scenario] = relationship(back_populates="commentaires")
    auteur: Mapped[User] = relationship()
    lectures: Mapped[list["LectureCommentaire"]] = relationship(cascade="all, delete-orphan")
    # Supprimer un commentaire d'origine supprime son fil.
    reponses: Mapped[list["Commentaire"]] = relationship(cascade="all, delete-orphan")

    @property
    def auteur_nom(self) -> str:
        return self.auteur.nom


class LectureCommentaire(Base):
    """Commentaire lu par un utilisateur (notification des non-lus). Son
    auteur l'a lu d'office."""

    __tablename__ = "lectures_commentaires"

    commentaire_id: Mapped[int] = mapped_column(ForeignKey("commentaires.id"), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    lu_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class Notation(Base):
    """Notation permacole complète persistée, par scénario et couple modèle/version (spec 11)."""

    __tablename__ = "notations"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    modele: Mapped[str] = mapped_column(String)
    version: Mapped[str] = mapped_column(String)
    # {ombelle: {note: 'A'..'G', points_positifs: [], points_negatifs: []}} pour les 12 ombelles.
    notes: Mapped[dict] = mapped_column(JSON)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

    scenario: Mapped[Scenario] = relationship(back_populates="notations")


class RessourceLiee(Base):
    """Résumé en cache d'une ressource que l'ERP rattache à un objet de
    l'écosystème (spec 10.5) : implantation, produit, plans, maquette… Clé :
    la référence ERP (partagée par les variantes d'un même objet réel). Hors
    conception (jamais dans une version) ; le détail se demande à l'ERP."""

    __tablename__ = "ressources_liees"
    __table_args__ = (
        UniqueConstraint("reference_externe", "ressource_id", name="uq_ressource_liee"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    reference_externe: Mapped[str] = mapped_column(String, index=True)
    ressource_id: Mapped[str] = mapped_column(String)  # identifiant fourni par l'ERP
    nature: Mapped[str] = mapped_column(String)  # implantation | produit | plans | maquette…
    libelle: Mapped[str] = mapped_column(String)
    application: Mapped[str] = mapped_column(String)
    lien: Mapped[str | None] = mapped_column(String, nullable=True)  # ouverture, résolu par l'ERP
    etat: Mapped[str | None] = mapped_column(String, nullable=True)
    synchronise_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)


class SynchroRessources(Base):
    """Dernière synchronisation des ressources d'une référence (y compris
    quand l'ERP n'en rattache aucune)."""

    __tablename__ = "synchro_ressources"

    reference_externe: Mapped[str] = mapped_column(String, primary_key=True)
    synchronise_le: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=maintenant)

