from functools import lru_cache

from .adapters.evaluation_mock import EvaluationServiceMock
from .adapters.export_erp_mock import ExportErpMock
from .adapters.nominatim import NominatimGeocodingAdapter
from .adapters.referentiel_guildes_mock import ReferentielGuildesMock
from .adapters.rendement_mock import RendementServiceMock
from .ports.evaluation import EvaluationServicePort
from .ports.export_erp import ExportErpPort
from .ports.geocoding import GeocodingPort
from .ports.referentiel_guildes import ReferentielGuildesPort
from .ports.rendement import RendementPort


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
def get_referentiel_guildes_port() -> ReferentielGuildesPort:
    return ReferentielGuildesMock()


@lru_cache
def get_export_erp_port() -> ExportErpPort:
    return ExportErpMock()
