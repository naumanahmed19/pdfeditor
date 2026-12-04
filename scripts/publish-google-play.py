"""Publish the signed PickPDF bundle to a Google Play track in one edit."""

import argparse
import hashlib
import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen


APP_PACKAGE = "com.xvelopers.pickpdf"
API_ROOT = "https://androidpublisher.googleapis.com"
APP_PATH = f"/androidpublisher/v3/applications/{APP_PACKAGE}"


def play_request(token, method, path, *, payload=None, bundle=None):
    headers = {"Authorization": f"Bearer {token}"}
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    if bundle is not None:
        headers["Content-Type"] = "application/octet-stream"
        headers["Content-Length"] = str(bundle.stat().st_size)

    def send(body):
        request = Request(API_ROOT + path, data=body, headers=headers, method=method)
        try:
            with urlopen(request, timeout=600 if bundle else 30) as response:
                body = response.read()
                return json.loads(body) if body else {}
        except HTTPError as error:
            message = error.read().decode(errors="replace")
            raise RuntimeError(f"Google Play {method} {path} returned {error.code}: {message}") from None

    if bundle is not None:
        with bundle.open("rb") as file:
            return send(file)
    return send(data)


def bundle_checksum(bundle):
    digest = hashlib.sha256()
    with bundle.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def publish(token, track, bundle, version, version_code):
    checksum = bundle_checksum(bundle)
    edit = play_request(token, "POST", f"{APP_PATH}/edits", payload={})
    edit_path = f"{APP_PATH}/edits/{quote(edit['id'], safe='')}"
    track_path = f"{edit_path}/tracks/{track}"
    releases = play_request(token, "GET", track_path).get("releases", [])
    existing_codes = [int(code) for release in releases for code in release.get("versionCodes", [])]
    if any(code > version_code for code in existing_codes):
        raise RuntimeError(f"Track {track} already has a newer build than {version}.")
    existing_bundles = play_request(token, "GET", f"{edit_path}/bundles").get("bundles", [])
    uploaded = next((item for item in existing_bundles if item["versionCode"] == version_code), None)
    if uploaded is not None and uploaded["sha256"].lower() != checksum:
        raise RuntimeError(f"Play already has different bundle bytes for version code {version_code}. Reuse the original bundle or release a new version.")
    if uploaded is not None and any(
        release["status"] == "completed" and str(version_code) in release.get("versionCodes", [])
        for release in releases
    ):
        print(f"Google Play {track} already contains the signed bundle for {version} ({version_code}).")
        return
    if any(release["status"] != "completed" for release in releases):
        raise RuntimeError(f"Track {track} has a draft, ongoing, or halted release. Resolve it in Play Console before publishing another build.")

    if uploaded is None:
        uploaded = play_request(token, "POST", f"/upload{edit_path}/bundles?uploadType=media", bundle=bundle)
        if uploaded["versionCode"] != version_code or uploaded["sha256"].lower() != checksum:
            raise RuntimeError("Google Play returned an unexpected bundle version or checksum. The edit has not been committed.")

    play_request(token, "PUT", track_path, payload={
        "track": track,
        "releases": [{"versionCodes": [str(version_code)], "status": "completed"}],
    })
    play_request(token, "POST", f"{edit_path}:commit")
    print(f"Google Play accepted {version} ({version_code}) for {track}. Check Play Console for review and rollout status.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("track", choices=("internal", "production"))
    parser.add_argument("bundle", type=Path)
    args = parser.parse_args()
    try:
        if not args.bundle.is_file():
            raise RuntimeError(f"Missing signed bundle: {args.bundle}")
        config = Path(__file__).resolve().parents[1] / "src-tauri" / "tauri.conf.json"
        version = json.loads(config.read_text(encoding="utf-8"))["version"]
        major, minor, patch = (int(part) for part in version.split("."))
        if not (0 <= minor < 1000 and 0 <= patch < 1000):
            raise RuntimeError(f"Release version {version} is outside Tauri's version-code range.")
        version_code = major * 1_000_000 + minor * 1_000 + patch
        if not 0 < version_code <= 2_100_000_000:
            raise RuntimeError(f"Version code {version_code} is outside Google Play's range.")
        if args.track == "production" and os.getenv("GITHUB_REF") != f"refs/tags/v{version}":
            raise RuntimeError(f"Production builds must be published from the v{version} tag.")
        token = os.getenv("PLAY_ACCESS_TOKEN")
        if not token:
            raise RuntimeError("Missing Google Play access token.")
        publish(token, args.track, args.bundle, version, version_code)
    except (OSError, RuntimeError, ValueError, KeyError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
