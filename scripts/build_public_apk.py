#!/usr/bin/env python3
"""
Build an installable Mobiely Android APK configured to connect from anywhere
to a public HTTPS server URL (defaults to /tmp/mobiely_public_url.txt created by
scripts/local_public_stack.py).

Usage:
  python3 scripts/build_public_apk.py
  python3 scripts/build_public_apk.py https://your-public-host.example
"""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import urllib.parse
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT_DIR / "web"
ANDROID_DIR = WEB_DIR / "android"
STATE_FILE = Path("/tmp/mobiely_public_url.txt")


def find_java_home() -> str:
    for cand in (
        os.environ.get("JAVA_HOME", ""),
        str(Path.home() / ".local/jdk-21"),
        "/usr/lib/jvm/java-21-openjdk-amd64",
    ):
        if cand and (Path(cand) / "bin/javac").exists():
            return cand
    raise RuntimeError("JDK 21 (javac) not found. Set JAVA_HOME to a JDK 21 installation.")


def find_android_sdk() -> str:
    for cand in (
        os.environ.get("ANDROID_HOME", ""),
        os.environ.get("ANDROID_SDK_ROOT", ""),
        str(Path.home() / "Android/Sdk"),
    ):
        if cand and Path(cand).is_dir():
            return cand
    raise RuntimeError("Android SDK not found. Set ANDROID_HOME.")


def main() -> int:
    if len(sys.argv) > 1:
        public_url = sys.argv[1].strip().rstrip("/")
    elif STATE_FILE.exists():
        public_url = STATE_FILE.read_text(encoding="utf-8").strip().rstrip("/")
    else:
        raise RuntimeError(
            "Pass a public server URL or start scripts/local_public_stack.py first."
        )

    parsed = urllib.parse.urlparse(public_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise RuntimeError(f"Invalid public URL: {public_url}")

    java_home = find_java_home()
    android_sdk = find_android_sdk()
    env = os.environ.copy()
    env.update(
        {
            "JAVA_HOME": java_home,
            "ANDROID_HOME": android_sdk,
            "ANDROID_SDK_ROOT": android_sdk,
            "GRADLE_OPTS": f"{env.get('GRADLE_OPTS', '')} -Djava.net.preferIPv4Stack=true".strip(),
            "PATH": f"{java_home}/bin:{env.get('PATH', '')}",
            "VITE_API_BASE_URL": public_url,
            "VITE_PUBLIC_WEB_URL": public_url,
            "VITE_APP_MODE": "mobile",
            "PUBLIC_WEB_HOST": parsed.hostname,
        }
    )

    print(f"[APK] Building web bundle for {public_url} (host={parsed.hostname})...", flush=True)
    subprocess.run(["npm", "run", "build"], cwd=str(WEB_DIR), env=env, check=True)
    print("[APK] Syncing Capacitor Android project...", flush=True)
    subprocess.run(["npx", "cap", "sync", "android"], cwd=str(WEB_DIR), env=env, check=True)
    print("[APK] Compiling Android debug APK via Gradle...", flush=True)
    gradlew = ANDROID_DIR / "gradlew"
    gradlew.chmod(gradlew.stat().st_mode | 0o111)
    subprocess.run(
        ["./gradlew", "assembleDebug", "--no-daemon"],
        cwd=str(ANDROID_DIR),
        env=env,
        check=True,
    )

    apk_src = ANDROID_DIR / "app/build/outputs/apk/debug/app-debug.apk"
    if not apk_src.exists():
        raise RuntimeError(f"Expected APK not found at {apk_src}")

    out_dir = Path(os.environ.get("APK_OUTPUT_DIR", str(ROOT_DIR.parent / "phones project/agent_hub")))
    out_dir.mkdir(parents=True, exist_ok=True)
    apk_dst = out_dir / "Mobiely-Public-Anywhere.apk"
    shutil.copy2(apk_src, apk_dst)
    size_mb = apk_dst.stat().st_size / (1024 * 1024)
    print(f"[APK] SUCCESS: {apk_dst} ({size_mb:.2f} MB) -> {public_url}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
