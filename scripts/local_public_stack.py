#!/usr/bin/env python3
"""
Launch Sudan Phones / Mobiely locally on this PC with LAN + public HTTPS tunnel access
(Cloudflare Quick Tunnel or custom PUBLIC_BASE_URL), routing both Web portals and
Android APKs from anywhere directly to this machine.

Usage:
  python3 scripts/local_public_stack.py
  PUBLIC_BASE_URL=https://your-domain.example python3 scripts/local_public_stack.py

Never prints database passwords or secret tokens.
"""
from __future__ import annotations

import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
WEB_DIR = ROOT_DIR / "web"
STATE_FILE = Path("/tmp/mobiely_public_url.txt")


def detect_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


def resolve_backend_python() -> str:
    """Find a Python interpreter with Django + Celery + psycopg installed."""
    candidates = [
        os.environ.get("BACKEND_PYTHON", ""),
        str(ROOT_DIR / ".venv/bin/python"),
        str(ROOT_DIR.parent / "sudan-phones-agy-qa/.venv/bin/python"),
        sys.executable,
    ]
    for cand in candidates:
        if not cand or not Path(cand).exists():
            continue
        check = subprocess.run(
            [cand, "-c", "import django, rest_framework, celery, psycopg"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        if check.returncode == 0:
            return cand
    return sys.executable


def resolve_postgres_env() -> dict[str, str]:
    """Use explicit POSTGRES_* env vars or read running agent-postgres Docker container."""
    env = {
        "POSTGRES_DB": os.environ.get("POSTGRES_DB", "sudan_phones_qa"),
        "POSTGRES_USER": os.environ.get("POSTGRES_USER", "postgres"),
        "POSTGRES_HOST": os.environ.get("POSTGRES_HOST", "127.0.0.1"),
        "POSTGRES_PORT": os.environ.get("POSTGRES_PORT", "5432"),
    }
    if "POSTGRES_PASSWORD" in os.environ:
        env["POSTGRES_PASSWORD"] = os.environ["POSTGRES_PASSWORD"]
        return env
    try:
        out = subprocess.check_output(
            [
                "docker",
                "inspect",
                "--format",
                "{{range .Config.Env}}{{println .}}{{end}}",
                "agent-postgres",
            ],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        for line in out.splitlines():
            if line.startswith("POSTGRES_PASSWORD="):
                env["POSTGRES_PASSWORD"] = line.split("=", 1)[1]
                break
    except Exception:
        env["POSTGRES_PASSWORD"] = ""
    return env


def start_cloudflare_tunnel(target_url: str, log_path: Path) -> tuple[subprocess.Popen, str]:
    cloudflared = shutil.which("cloudflared") or str(Path.home() / ".local/bin/cloudflared")
    if not Path(cloudflared).exists():
        raise RuntimeError(f"cloudflared binary not found at {cloudflared}")
    log_f = open(log_path, "w", encoding="utf-8")
    proc = subprocess.Popen(
        [cloudflared, "tunnel", "--no-autoupdate", "--url", target_url],
        stdout=log_f,
        stderr=subprocess.STDOUT,
        text=True,
    )
    pattern = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")
    deadline = time.time() + 30
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError("cloudflared exited before producing a public URL")
        content = log_path.read_text(encoding="utf-8", errors="ignore")
        match = pattern.search(content)
        if match:
            return proc, match.group(0)
        time.sleep(0.5)
    proc.terminate()
    raise RuntimeError("Timed out waiting for Cloudflare Quick Tunnel URL")


def main() -> int:
    lan_ip = detect_lan_ip()
    backend_port = int(os.environ.get("BACKEND_PORT", "8000"))
    web_port = int(os.environ.get("WEB_PORT", "3000"))
    pg_env = resolve_postgres_env()

    procs: list[subprocess.Popen] = []

    def cleanup(*_args: object) -> None:
        for p in reversed(procs):
            if p.poll() is None:
                p.terminate()
        for p in reversed(procs):
            try:
                p.wait(timeout=5)
            except Exception:
                p.kill()

    signal.signal(signal.SIGTERM, lambda *a: (cleanup(), sys.exit(0)))
    signal.signal(signal.SIGINT, lambda *a: (cleanup(), sys.exit(0)))

    try:
        public_url = os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/")
        if not public_url:
            tunnel_log = Path("/tmp/mobiely_cloudflared.log")
            tunnel_proc, public_url = start_cloudflare_tunnel(
                f"http://127.0.0.1:{web_port}", tunnel_log
            )
            procs.append(tunnel_proc)

        parsed_pub = urllib.parse.urlparse(public_url)
        pub_host = parsed_pub.hostname or ""
        STATE_FILE.write_text(public_url + "\n", encoding="utf-8")

        allowed_hosts = [
            "localhost",
            "127.0.0.1",
            "[::1]",
            lan_ip,
        ]
        if pub_host and pub_host not in allowed_hosts:
            allowed_hosts.append(pub_host)

        origins = [
            f"http://localhost:{web_port}",
            f"http://127.0.0.1:{web_port}",
            f"http://{lan_ip}:{web_port}",
            "http://localhost",
            "https://localhost",
            "capacitor://localhost",
            public_url,
        ]

        backend_env = os.environ.copy()
        backend_env.update(pg_env)
        backend_env.update(
            {
                "DJANGO_DEBUG": os.environ.get("DJANGO_DEBUG", "True"),
                "DJANGO_ALLOWED_HOSTS": ",".join(allowed_hosts),
                "CORS_ALLOWED_ORIGINS": ",".join(origins),
                "CSRF_TRUSTED_ORIGINS": ",".join(origins),
                "MEDIA_STORAGE_BACKEND": "core.media.storage.LocalDiskStorage",
                "MEDIA_LOCAL_ROOT": str(BACKEND_DIR / "media_storage"),
                "MEDIA_LOCAL_BASE_URL": public_url,
                "R2_PUBLIC_DOMAIN": f"{public_url}/media-transfer",
                "MEDIA_PROCESS_INLINE": "True",
                "PUBLIC_LISTING_BASE_URL": f"{public_url}/?listing=",
                "TRUSTED_PROXY_COUNT": "1",
            }
        )

        backend_python = resolve_backend_python()
        django_log = open("/tmp/mobiely_django.log", "w", encoding="utf-8")
        django_proc = subprocess.Popen(
            [
                backend_python,
                str(BACKEND_DIR / "manage.py"),
                "runserver",
                f"0.0.0.0:{backend_port}",
                "--noreload",
            ],
            cwd=str(BACKEND_DIR),
            env=backend_env,
            stdout=django_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(django_proc)

        web_env = os.environ.copy()
        web_env.update(
            {
                "VITE_PROXY_TARGET": f"http://127.0.0.1:{backend_port}",
                "VITE_PUBLIC_WEB_URL": public_url,
            }
        )
        vite_log = open("/tmp/mobiely_vite.log", "w", encoding="utf-8")
        vite_proc = subprocess.Popen(
            ["npm", "run", "dev", "--", "--port", str(web_port), "--host", "0.0.0.0"],
            cwd=str(WEB_DIR),
            env=web_env,
            stdout=vite_log,
            stderr=subprocess.STDOUT,
        )
        procs.append(vite_proc)

        print("========================================================", flush=True)
        print("Mobiely Local + Public Stack Running!", flush=True)
        print(f"  Public HTTPS URL (Anywhere / APK): {public_url}", flush=True)
        print(f"  LAN URL (Same Wi-Fi):              http://{lan_ip}:{web_port}", flush=True)
        print(f"  Localhost Web:                     http://127.0.0.1:{web_port}", flush=True)
        print(f"  Localhost API:                     http://127.0.0.1:{backend_port}/api/v1/health", flush=True)
        print(f"  State file:                        {STATE_FILE}", flush=True)
        print("========================================================", flush=True)

        while True:
            for p in procs:
                if p.poll() is not None:
                    print(f"Child process exited with code {p.returncode}", file=sys.stderr, flush=True)
                    cleanup()
                    return p.returncode or 1
            time.sleep(2)
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr, flush=True)
        cleanup()
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
