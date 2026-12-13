import json, os, re, time, urllib.request

with open("books_map.json") as f:
    books = json.loads(re.sub(r',\s*([}\]])', r'\1', f.read()))

headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0",
    "Referer": "https://www.chess.com/play/computer"
}

for name, path in books.items():
    url = "https://web.archive.org/web/20250308023553id_/https://www.chess.com" + path
    out = f"{name}.bin"
    if os.path.exists(out) and os.path.getsize(out) > 0:
        print(f"Skipping {name} (already exists)")
        continue

    print(f"Downloading {name}...")
    try:
        req = urllib.request.Request(url, headers=headers)
        with urllib.request.urlopen(req) as resp, open(out, "wb") as f_out:
            f_out.write(resp.read())
        time.sleep(0.5)  # small delay so Cloudflare doesn't rate-limit you
    except Exception as e:
        print(f"  Failed {name}: {e}")