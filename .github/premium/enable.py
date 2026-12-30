"""Activate the verified production endpoint in the static site after a Worker deploy."""
from pathlib import Path
import json
import re
import sys
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))


def probe(endpoint):
    if not re.fullmatch(r"https://presence-premium\.[a-z0-9-]+\.workers\.dev", endpoint):
        raise SystemExit("Expected the production presence-premium Worker URL")
    origin = "https://presence.news"
    headers = {"Origin": origin, "Content-Type": "application/json"}
    with urllib.request.urlopen(urllib.request.Request(endpoint + "/health", headers=headers), timeout=15) as result:
        if result.url != endpoint + "/health" or json.load(result) != {
            "origin": origin, "version": 1, "service": "presence-premium"
        }:
            raise SystemExit("Wrong service, version or allowed origin")
    try:
        urllib.request.urlopen(urllib.request.Request(endpoint + "/me", data=b"{}", headers=headers), timeout=15)
    except urllib.error.HTTPError as error:
        if error.code == 401 and error.headers.get("Access-Control-Allow-Origin") == origin:
            return
    raise SystemExit("Unexpected session access or CORS settings")


if __name__ == "__main__":
    from build_seo import update_asset_versions
    from site_routes import content_pages
    endpoint = sys.argv[1].rstrip("/")
    probe(endpoint)
    (ROOT / "assets/data/premium-api.json").write_text(json.dumps({"origin": endpoint})+"\n", encoding="utf-8")
    update_asset_versions(content_pages())
