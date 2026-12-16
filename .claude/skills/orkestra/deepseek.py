"""DeepSeek API'ye tek seferlik çağrı (yalnız stdlib).

Kullanım:
  py -3 deepseek.py --models
  py -3 deepseek.py prompt.md [--system sistem.md] [--model MODEL] > cevap.md
  (prompt dosyası yoksa stdin okunur)

Anahtar: DEEPSEEK_API_KEY ortam değişkeni; yoksa Windows kullanıcı ortamı
(setx ile yazılan, oturumu yeniden başlatmadan). Anahtar hiçbir yere yazdırılmaz.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request

API = "https://api.deepseek.com"
DEFAULT_MODEL = "deepseek-flash"


def api_key():
    key = os.environ.get("DEEPSEEK_API_KEY")
    if not key and sys.platform == "win32":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
                key = winreg.QueryValueEx(k, "DEEPSEEK_API_KEY")[0]
        except OSError:
            pass
    if not key:
        sys.exit("DEEPSEEK_API_KEY yok. Ayrı bir PowerShell'de: setx DEEPSEEK_API_KEY \"sk-...\"")
    return key.strip()


def call(path, body=None):
    req = urllib.request.Request(
        API + path,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": "Bearer " + api_key(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        sys.exit(f"HTTP {e.code}: {e.read().decode(errors='replace')[:500]}")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser()
    p.add_argument("prompt", nargs="?")
    p.add_argument("--system")
    p.add_argument("--model", default=DEFAULT_MODEL)
    p.add_argument("--models", action="store_true")
    a = p.parse_args()

    if a.models:
        print("\n".join(m["id"] for m in call("/models")["data"]))
        return

    read = lambda f: open(f, encoding="utf-8").read()
    msgs = [{"role": "system", "content": read(a.system)}] if a.system else []
    msgs.append({"role": "user", "content": read(a.prompt) if a.prompt else sys.stdin.read()})
    r = call("/chat/completions", {"model": a.model, "messages": msgs})
    print(r["choices"][0]["message"]["content"])
    print(f"[{r.get('model')} usage {json.dumps(r.get('usage', {}))}]", file=sys.stderr)


if __name__ == "__main__":
    main()
