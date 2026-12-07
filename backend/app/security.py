import hashlib
import re
import secrets
from collections import deque
from contextlib import closing
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import monotonic, time
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from .storage import Database, connect

HOSTED_COOKIE = "__Host-bizintel-session"
LOCAL_COOKIE = "bizintel-local-session"
SESSION_SECONDS = 8 * 3600
MAX_LOGIN_BYTES = 4096
USERNAME = re.compile(r"[a-z0-9][a-z0-9._-]{2,31}", re.ASCII | re.IGNORECASE)
LOCAL_ORIGINS = {
    f"http://{host}:{port}"
    for host in ("127.0.0.1", "localhost", "[::1]")
    for port in (4173, 5173, 8080)
}
KDF_SLOTS = BoundedSemaphore(2)
DUMMY_SALT = secrets.token_bytes(16)
DUMMY_DIGEST = bytes(32)


class Credentials(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class Account(BaseModel):
    id: int
    username: str


class SessionStatus(BaseModel):
    account: Account | None


class AccountSecurity:
    def __init__(self, *, hosted_origin: str | None = None, local_port: int = 8080):
        self.secure = hosted_origin is not None
        self.cookie = HOSTED_COOKIE if self.secure else LOCAL_COOKIE
        if hosted_origin is not None:
            parsed = urlsplit(hosted_origin)
            if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
                    or parsed.path not in {"", "/"} or parsed.query or parsed.fragment):
                raise ValueError("Set an HTTPS origin for the hosted workspace.")
            self.origins = {hosted_origin.rstrip("/")}
        else:
            self.origins = LOCAL_ORIGINS | {
                f"http://{host}:{local_port}" for host in ("127.0.0.1", "localhost", "[::1]")
            }
        self.lock = Lock()
        self.attempts: dict[tuple[str, str], deque[float]] = {}

    def require_origin(self, request: Request) -> None:
        if request.headers.get("origin") not in self.origins:
            raise HTTPException(status_code=403, detail="Open BizIntel from its configured web address.")

    def throttle(self, request: Request, *, signup: bool, username: str) -> None:
        address = request.client.host if request.client else "unknown"
        checks = [(("signup" if signup else "signin", address), 8 if signup else 40)]
        if not signup:
            checks.append((("username", username), 12))
        with self.lock:
            now = monotonic()
            for key, attempts in list(self.attempts.items()):
                while attempts and attempts[0] <= now - 60:
                    attempts.popleft()
                if not attempts:
                    del self.attempts[key]
            if len(self.attempts) >= 4096 or any(len(self.attempts.get(key, ())) >= limit for key, limit in checks):
                raise HTTPException(status_code=429, detail="Too many attempts. Try again in a minute.")
            for key, _ in checks:
                self.attempts.setdefault(key, deque()).append(now)


def account_db(path: Path):
    db = connect(path)
    try:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                salt BLOB NOT NULL,
                password_hash BLOB NOT NULL
            );
            CREATE TABLE IF NOT EXISTS account_sessions (
                token_hash BLOB PRIMARY KEY,
                account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                expires_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS account_sessions_expiry ON account_sessions(expires_at);
        """)
    except Exception:
        db.close()
        raise
    return db


def password_hash(password: str, salt: bytes) -> bytes:
    if not KDF_SLOTS.acquire(blocking=False):
        raise HTTPException(status_code=503, detail="The sign-in service is busy. Try again shortly.")
    try:
        return hashlib.scrypt(
            password.encode("utf-8"), salt=salt, n=2**15, r=8, p=3, maxmem=64 * 1024 * 1024, dklen=32,
        )
    finally:
        KDF_SLOTS.release()


def token_hash(token: str) -> bytes:
    return hashlib.sha256(token.encode("ascii")).digest()


def presented_token(request: Request, security: AccountSecurity) -> str:
    token = request.cookies.get(security.cookie, "")
    return token if len(token) == 43 and token.isascii() else ""


def lookup_account(request: Request, path: Database) -> Account | None:
    security = request.app.state.account_security
    token = presented_token(request, security)
    if not token:
        return None
    with closing(account_db(path)) as db:
        row = db.execute("""
            SELECT accounts.id, accounts.username FROM accounts
            JOIN account_sessions ON account_sessions.account_id = accounts.id
            WHERE token_hash = ? AND expires_at > ?
        """, (token_hash(token), int(time()))).fetchone()
    return Account.model_validate(dict(row)) if row is not None else None


def require_account(
    request: Request, account: Annotated[Account | None, Depends(lookup_account)],
) -> Account:
    if account is None:
        raise HTTPException(status_code=401, detail="Sign in to open your workspace.")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        request.app.state.account_security.require_origin(request)
    return account


CurrentAccount = Annotated[Account, Depends(require_account)]


def authenticate(path: Path, username: str, password: str, previous_token: str, *, signup: bool):
    if signup:
        salt = secrets.token_bytes(16)
        digest = password_hash(password, salt)
    else:
        with closing(account_db(path)) as db:
            user = db.execute(
                "SELECT id, salt, password_hash FROM accounts WHERE username = ?", (username,),
            ).fetchone()
        candidate = password_hash(password, user["salt"] if user else DUMMY_SALT)
        expected = user["password_hash"] if user else DUMMY_DIGEST
        if not secrets.compare_digest(candidate, expected) or user is None:
            raise HTTPException(status_code=401, detail="Username or password is incorrect.")

    token = secrets.token_urlsafe(32)
    now = int(time())
    with closing(account_db(path)) as db, db:
        if signup:
            cursor = db.execute(
                "INSERT INTO accounts (username, salt, password_hash) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING",
                (username, salt, digest),
            )
            if cursor.rowcount != 1:
                raise HTTPException(status_code=409, detail="That username is unavailable.")
            account_id = cursor.lastrowid
        else:
            account_id = user["id"]
        db.execute("DELETE FROM account_sessions WHERE expires_at <= ?", (now,))
        if previous_token:
            db.execute("DELETE FROM account_sessions WHERE token_hash = ?", (token_hash(previous_token),))
        db.execute(
            "INSERT INTO account_sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)",
            (token_hash(token), account_id, now + SESSION_SECONDS),
        )
    return Account(id=account_id, username=username), token


async def read_credentials(request: Request) -> Credentials:
    if request.headers.get("content-type", "").split(";", 1)[0] != "application/json":
        raise HTTPException(status_code=415, detail="Send sign-in details as JSON.")
    payload = bytearray()
    async for chunk in request.stream():
        if len(payload) + len(chunk) > MAX_LOGIN_BYTES:
            raise HTTPException(status_code=413, detail="The request is too large.")
        payload.extend(chunk)
    try:
        return Credentials.model_validate_json(bytes(payload))
    except ValidationError as error:
        raise HTTPException(status_code=422, detail="Enter a valid username and password.") from error


def session_routes(security: AccountSecurity) -> APIRouter:
    router = APIRouter()

    @router.get("/api/session")
    def status(account: Annotated[Account | None, Depends(lookup_account)]) -> SessionStatus:
        return SessionStatus(account=account)

    async def start_session(request: Request, response: Response, path: Path, *, signup: bool) -> SessionStatus:
        security.require_origin(request)
        form = await read_credentials(request)
        username = form.username.strip()
        if not USERNAME.fullmatch(username):
            raise HTTPException(status_code=422, detail="Use 3–32 letters, numbers, dots, underscores, or hyphens for your username.")
        username = username.lower()
        if signup and len(form.password) < 15:
            raise HTTPException(status_code=422, detail="Choose a password with at least 15 characters.")
        security.throttle(request, signup=signup, username=username)
        account, token = await run_in_threadpool(
            authenticate, path, username, form.password, presented_token(request, security), signup=signup,
        )
        response.set_cookie(
            security.cookie, token, max_age=SESSION_SECONDS, path="/", httponly=True,
            secure=security.secure, samesite="strict",
        )
        return SessionStatus(account=account)

    @router.post("/api/accounts", status_code=201)
    async def register(request: Request, response: Response, path: Database) -> SessionStatus:
        return await start_session(request, response, path, signup=True)

    @router.post("/api/session")
    async def login(request: Request, response: Response, path: Database) -> SessionStatus:
        return await start_session(request, response, path, signup=False)

    @router.delete("/api/session", status_code=204)
    def logout(request: Request, path: Database) -> Response:
        security.require_origin(request)
        token = presented_token(request, security)
        if token:
            with closing(account_db(path)) as db, db:
                db.execute("DELETE FROM account_sessions WHERE token_hash = ?", (token_hash(token),))
        response = Response(status_code=204)
        response.delete_cookie(security.cookie, path="/", httponly=True, secure=security.secure, samesite="strict")
        return response

    return router
