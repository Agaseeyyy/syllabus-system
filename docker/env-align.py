#!/usr/bin/env python3
"""Verify (and optionally sync) the shared auth values between local env files.

Docker reads backend/.env and frontend/.env directly (per-service env_file);
the root .env is just a symlink to backend/.env for Compose interpolation, so
there is nothing to generate. The values that must agree in both files are
BETTER_AUTH_SECRET and AUTH_COOKIE_SECURE:

Usage:
  python3 docker/env-align.py            # check only (default)
  python3 docker/env-align.py --check    # same
  python3 docker/env-align.py --sync-secret
      # copy BETTER_AUTH_SECRET + AUTH_COOKIE_SECURE from backend/.env
      # into frontend/.env, then re-check

Secret values are never printed.
"""
import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_ENV = ROOT / "backend" / ".env"
FRONTEND_ENV = ROOT / "frontend" / ".env"
SHARED_KEYS = ("BETTER_AUTH_SECRET", "AUTH_COOKIE_SECURE")


def parse_env(path: Path) -> dict:
    out = {}
    if not path.exists():
        return out
    for line in path.read_text(errors="replace").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        else:
            idx = val.find(" #")
            if idx != -1:
                val = val[:idx].rstrip()
        out[key] = val
    return out


def fmt(v: str) -> str:
    if v == "":
        return ""
    if any(c in v for c in " \t#\"'\\$`"):
        esc = v.replace("\\", "\\\\").replace('"', '\\"').replace("$", "$$")
        return f'"{esc}"'
    return v


def check() -> int:
    backend = parse_env(BACKEND_ENV)
    frontend = parse_env(FRONTEND_ENV)
    ok = True

    bsec, fsec = backend.get("BETTER_AUTH_SECRET", ""), frontend.get("BETTER_AUTH_SECRET", "")
    if bsec and fsec and bsec == fsec:
        print("BETTER_AUTH_SECRET: MATCH (backend/.env == frontend/.env)")
    elif not bsec or not fsec:
        print("BETTER_AUTH_SECRET: MISSING in backend/.env and/or frontend/.env")
        ok = False
    else:
        print("BETTER_AUTH_SECRET: MISMATCH — run with --sync-secret or copy the value to both files")
        ok = False

    # Unset AUTH_COOKIE_SECURE behaves as "false" (see backend/.env.example).
    bcook = backend.get("AUTH_COOKIE_SECURE", "") or "false"
    fcook = frontend.get("AUTH_COOKIE_SECURE", "") or "false"
    if bcook == fcook:
        print(f"AUTH_COOKIE_SECURE: MATCH ({bcook})")
    else:
        print("AUTH_COOKIE_SECURE: MISMATCH — run with --sync-secret or set the same value in both files")
        ok = False

    return 0 if ok else 1


def sync_secret() -> int:
    backend = parse_env(BACKEND_ENV)
    if not backend.get("BETTER_AUTH_SECRET"):
        print("BETTER_AUTH_SECRET missing in backend/.env — nothing to sync")
        return 1

    lines = FRONTEND_ENV.read_text(errors="replace").splitlines() if FRONTEND_ENV.exists() else []
    written = set()
    for i, line in enumerate(lines):
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        key = stripped.partition("=")[0].strip()
        if key in SHARED_KEYS and key in backend:
            lines[i] = f"{key}={fmt(backend[key])}"
            written.add(key)
    for key in SHARED_KEYS:
        if key not in written and key in backend:
            lines.append(f"{key}={fmt(backend[key])}")
            written.add(key)

    FRONTEND_ENV.write_text("\n".join(lines) + "\n")
    print(f"synced {sorted(written)} from backend/.env into frontend/.env")
    return check()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="verify only (default)")
    ap.add_argument("--sync-secret", action="store_true",
                    help="copy shared auth values from backend/.env to frontend/.env, then check")
    args = ap.parse_args()
    return sync_secret() if args.sync_secret else check()


if __name__ == "__main__":
    sys.exit(main())
