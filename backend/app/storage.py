import os
import sqlite3
from pathlib import Path
from typing import Annotated

from fastapi import Depends

DEFAULT_DB = Path(__file__).resolve().parents[1] / "data" / "bizintel.sqlite3"


def database_path() -> Path:
    return Path(os.environ.get("BIZINTEL_DB_PATH") or DEFAULT_DB).expanduser()


Database = Annotated[Path, Depends(database_path)]


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path, timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection
