"""Database engine and session factory management."""

import os
from typing import Generator
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from football_engine.db.models import Base

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///meball.db")

# For SQLite, enable foreign keys and multithreading
engine_kwargs = {}
if DATABASE_URL.startswith("sqlite"):
    engine_kwargs["connect_args"] = {"check_same_thread": False}

engine = create_engine(DATABASE_URL, **engine_kwargs)

if DATABASE_URL.startswith("sqlite"):
    from sqlalchemy import event

    @event.listens_for(engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db(target_engine=engine) -> None:
    """Creates all tables declared in models."""
    Base.metadata.create_all(bind=target_engine)


def get_db_session() -> Generator[Session, None, None]:
    """Dependency generator for FastAPI routes or workers."""
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
