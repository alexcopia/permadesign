from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Element, Scenario, Terrain

ELEMENTS_DEMO = [
    ("guilde", "point", {"type": "point", "x": 4, "y": 3}, "Guilde pommier"),
    (
        "guilde",
        "cercle",
        {"type": "cercle", "centre_x": 10, "centre_y": 6, "rayon": 2.5},
        "Guilde noyer",
    ),
    (
        "guilde",
        "polygone",
        {"type": "polygone", "points": [[14, 2], [18, 3], [17, 7], [13, 6]]},
        "Guilde haie fruitière",
    ),
    ("mare", "cercle", {"type": "cercle", "centre_x": 6, "centre_y": 12, "rayon": 3}, "Mare"),
    (
        "poulailler",
        "polygone",
        {
            "type": "polygone",
            "points": [[15, 11], [17.5, 11], [17.5, 13], [15, 13]],
            "rayon_angles": 0,
        },
        "Poulailler",
    ),
    (
        "chemin",
        "ligne",
        {"type": "ligne", "points": [[0, 8], [5, 8], [9, 10], [14, 10], [16, 11]]},
        "Chemin principal",
    ),
]


def seed_si_vide(session: Session) -> None:
    if session.scalars(select(Terrain)).first() is not None:
        return

    terrain = Terrain(
        nom="Tiers-lieu de Segré (démo)", ancrage_lat=47.6866, ancrage_lon=-0.8724
    )
    session.add(terrain)
    session.flush()

    scenario = Scenario(terrain_id=terrain.id, nom="Scénario de démonstration")
    session.add(scenario)
    session.flush()

    for type_catalogue, primitive, geometrie, nom in ELEMENTS_DEMO:
        session.add(
            Element(
                scenario_id=scenario.id,
                type_catalogue=type_catalogue,
                primitive_geometrique=primitive,
                geometrie=geometrie,
                nom=nom,
            )
        )
    session.commit()
