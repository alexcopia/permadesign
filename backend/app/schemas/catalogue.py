from pydantic import BaseModel, ConfigDict


class CategorieMenuOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    libelle: str
    ordre: int


class TypeCatalogueOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    slug: str
    libelle: str
    primitives: list[str]
    categorie_erp_defaut: str
    cultivable: bool
    est_zone: str | None
    schema_attributs: list[dict]
    icone: dict
    pose_rectangulaire: bool
    fixe_toolbar: bool
    masque_toolbar: bool
    categories_menu: list[str]
    echelles: list[str]


class CatalogueOut(BaseModel):
    categories: list[CategorieMenuOut]
    types: list[TypeCatalogueOut]
