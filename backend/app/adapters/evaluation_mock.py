"""Mock du moteur d'évaluation : valeurs déterministes dérivées du contenu du
scénario, pour que l'interface réagisse aux modifications sans appel externe.
Le remplacement par un vrai appel HTTP se fera sans toucher au reste du code."""

import hashlib

from ..ports.evaluation import EvaluationServicePort
from ..schemas.evaluation import OMBELLES

LETTRES = ["A", "B", "C", "D", "E", "F", "G"]


def _lettre(score: float) -> str:
    """score 0..1 (1 = meilleur) -> A..G"""
    index = min(6, max(0, int(round((1 - score) * 6))))
    return LETTRES[index]


class EvaluationServiceMock(EvaluationServicePort):
    async def get_indicateurs(self, payload: dict) -> dict:
        s = payload["synthese"]
        financier = s["aire_wrk_m2"] * 150 + s["nb_elements_wrk"] * 500 + s["nb_flux"] * 50
        ratio_vivant = s["aire_gld_m2"] / s["aire_elements_m2"] if s["aire_elements_m2"] else 0
        autonomie = min(1.0, 0.1 * s["nb_guildes"] + 0.15 * s["nb_flux_nourriture"])
        return {
            "modele": payload["modele"],
            "version": payload["version"],
            "financier": round(financier, 2),
            "ecologique": _lettre(min(1.0, ratio_vivant * 2)),
            "autonomie": round(autonomie, 2),
            "temps_travail_h_an": round(s["temps_travail_h_an"], 1),
            "rendement_kg_an": round(s["rendement_kg_an"], 1),
        }

    async def get_notation(self, payload: dict) -> dict:
        s = payload["synthese"]
        ratio_vivant = s["aire_gld_m2"] / s["aire_elements_m2"] if s["aire_elements_m2"] else 0
        base = {
            "biodiversite": min(1.0, ratio_vivant * 2 + 0.1 * s["nb_zones"]),
            "autosuffisance_alimentaire": min(1.0, 0.15 * s["nb_guildes"]),
            "autonomie_eau": min(1.0, 0.3 * s["nb_elements_eau"]),
            "social": min(1.0, 0.2 * s["nb_flux"]),
            "permacircularite": min(1.0, 0.2 * s["nb_flux"] + ratio_vivant),
        }
        notes: dict[str, dict] = {}
        empreinte = hashlib.sha256(str(sorted(s.items())).encode()).hexdigest()
        for i, ombelle in enumerate(OMBELLES):
            # Score de base par ombelle, complété par une variation déterministe.
            score = base.get(ombelle, 0.35 + (int(empreinte[i * 2 : i * 2 + 2], 16) % 40) / 100)
            note = _lettre(score)
            notes[ombelle] = {
                "note": note,
                "points_positifs": (
                    [f"{s['nb_guildes']} guilde(s) et {s['nb_zones']} zone(s) en place"]
                    if score > 0.5
                    else []
                ),
                "points_negatifs": (
                    ["Peu d'éléments contribuent à cette ombelle pour l'instant"]
                    if score <= 0.5
                    else []
                ),
            }
        return {"modele": payload["modele"], "version": payload["version"], "notes": notes}
