class IntrouvableError(Exception):
    pass


class ValidationMetierError(Exception):
    pass


class ConflitError(Exception):
    """Action refusée faute de confirmation : elle effacerait du travail (409)."""
