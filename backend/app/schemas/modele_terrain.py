from pydantic import BaseModel


class PatchModeleOut(BaseModel):
    """Patch Δz d'un ouvrage (grille locale est/nord, comme le MNT) : nœud
    (i, j) à est = origine_est_m + j·pas_m, nord = origine_nord_m − i·pas_m.
    `deltas_b64` : float32 little-endian (nb_lignes × nb_colonnes), en base64."""

    element_id: int
    ordre: int
    pas_m: float
    origine_est_m: float
    origine_nord_m: float
    nb_colonnes: int
    nb_lignes: int
    deltas_b64: str
    deblai_m3: float
    remblai_m3: float
    cote_cible_m: float | None = None


class BilanModeleOut(BaseModel):
    """Totaux du scénario, m³ en place. Solde > 0 : terre excédentaire."""

    deblai_m3: float
    remblai_m3: float
    solde_m3: float


class ModeleTerrainOut(BaseModel):
    # False sans MNT importé : pas de modelé possible.
    disponible: bool
    patchs: list[PatchModeleOut]
    bilan: BilanModeleOut
