from pydantic import BaseModel

# Nommage aligné sur l'API ERP Guild (03_ERP_guild_API.yaml) : Guild, layer, use.


class PlantInGuildOut(BaseModel):
    botanical_name: str
    common_name: str
    layer: str  # canopy|tree|shrub|herb|ground_cover|climbing|root|helophytes|hydrophytes
    use: str  # Feeders|Fertilisers|Diggers|Mulchers|Climbers|Supporters|Protectors|Attractors


class GuildeModeleOut(BaseModel):
    id: int | str  # « guild:42 » dans l'ERP ; un simple numéro dans le référentiel fictif
    name: str
    shortname: str
    description: str
    guild_type: str  # ESTABLISHMENT|SUPPORT|PERMA|ORNAMENTAL... (GuildTypeEnum)
    categorie: str  # etablissement|nourriciere|biodiversite|paysagere (glossaire §7), ou vide
    zones_compatibles: list[float]  # vide : non précisé
    plants: list[PlantInGuildOut]
