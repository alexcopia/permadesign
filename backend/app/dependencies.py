from functools import lru_cache

from .adapters.evaluation_mock import EvaluationServiceMock
from .adapters.nominatim import NominatimGeocodingAdapter
from .ports.evaluation import EvaluationServicePort
from .ports.geocoding import GeocodingPort


@lru_cache
def get_geocoding_port() -> GeocodingPort:
    return NominatimGeocodingAdapter()


@lru_cache
def get_evaluation_port() -> EvaluationServicePort:
    return EvaluationServiceMock()
