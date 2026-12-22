from pathlib import Path

from fastapi import Depends
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

DB_PATH = Path(__file__).resolve().parent.parent / "permadesign.db"

engine = create_engine(f"sqlite:///{DB_PATH}", connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_session():
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


# Session d'une requête, à utiliser partout (`session: Session = SESSION`).
# Portée « function » : le commit a lieu AVANT l'envoi de la réponse. Avec la
# portée par défaut (« request »), il a lieu après : un commit en échec serait
# annoncé comme réussi au client. Une même portée partout, sinon FastAPI ouvre
# deux sessions distinctes dans la même requête.
SESSION = Depends(get_session, scope="function")
