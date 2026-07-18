from sqlalchemy import JSON, Float, ForeignKey, String
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Terrain(Base):
    __tablename__ = "terrains"

    id: Mapped[int] = mapped_column(primary_key=True)
    nom: Mapped[str] = mapped_column(String)
    ancrage_lat: Mapped[float] = mapped_column(Float)
    ancrage_lon: Mapped[float] = mapped_column(Float)
    taille_cellule_m: Mapped[float] = mapped_column(Float, default=0.4)

    scenarios: Mapped[list["Scenario"]] = relationship(
        back_populates="terrain", cascade="all, delete-orphan"
    )


class Scenario(Base):
    __tablename__ = "scenarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    terrain_id: Mapped[int] = mapped_column(ForeignKey("terrains.id"))
    nom: Mapped[str] = mapped_column(String)

    terrain: Mapped[Terrain] = relationship(back_populates="scenarios")
    elements: Mapped[list["Element"]] = relationship(
        back_populates="scenario", cascade="all, delete-orphan"
    )


class Element(Base):
    __tablename__ = "elements"

    id: Mapped[int] = mapped_column(primary_key=True)
    scenario_id: Mapped[int] = mapped_column(ForeignKey("scenarios.id"))
    type_catalogue: Mapped[str] = mapped_column(String)
    primitive_geometrique: Mapped[str] = mapped_column(String)
    geometrie: Mapped[dict] = mapped_column(JSON)
    nom: Mapped[str | None] = mapped_column(String, nullable=True)

    scenario: Mapped[Scenario] = relationship(back_populates="elements")
