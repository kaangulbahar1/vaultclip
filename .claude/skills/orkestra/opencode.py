"""OpenCode Go ajanını işe göre seçilen modelle koşturur.

Kullanım:
  py -3 .claude/skills/orkestra/opencode.py IS prompt.md [--model saglayici/model] [--salt-okur] > cevap.md
  py -3 .claude/skills/orkestra/opencode.py --kullanim

IS: kod, zor-kod, test, inceleme, ikinci-gorus, metin, hizli (eşleme SKILL.md'de).
Ajan depoda çalışır ve dosyaları kendisi düzenler; izinler depo kökündeki opencode.json'da
(.env* okunamaz, commit/push/yayın yasak, proje dışı yasak). --salt-okur plan ajanıyla koşar, dosyaya yazamaz.
Anahtar: OPENCODE_API_KEY, Windows kullanıcı ortamında. Betik anahtarı hiçbir yere yazmaz.
"""
import json, os, subprocess, sys, time, urllib.request
from pathlib import Path

MODELLER = {
    "kod": "opencode-go/deepseek-v4.1-flash",
    "zor-kod": "opencode-go/deepseek-v4-pro",
    "test": "opencode-go/deepseek-v4.1-flash",
    "inceleme": "opencode-go/deepseek-v4-pro",
    "ikinci-gorus": "opencode-go/deepseek-v4-pro",
    "metin": "opencode-go/deepseek-v4.1-flash",
    "hizli": "opencode-go/deepseek-v4.1-flash",
}
SALT_OKUR = {"inceleme", "ikinci-gorus"}
# OpenCode Go limiti dolunca iş durmasın: aynı model DeepSeek'in kendi API'sinden (DEEPSEEK_API_KEY) koşar.
YEDEK = {
    "opencode-go/deepseek-v4.1-flash": "opencode/deepseek-v4.1-flash-free",
    "opencode-go/deepseek-v4-pro": "opencode/deepseek-v4.1-flash-free",
}


def go_dolu():
    try:
        istek = urllib.request.Request(
            "https://opencode.ai/inference/go/v1/usage",
            headers={"Authorization": f"Bearer {anahtar()}", "User-Agent": "arkipel-orkestra/1.0"},
        )
        with urllib.request.urlopen(istek, timeout=15) as y:
            d = json.load(y).get("usage", {})
        return any(float((d.get(a) or {}).get("percent") or 0) >= 97 for a in ("rolling", "weekly", "monthly"))
    except Exception:
        return False
KOK = Path(__file__).resolve().parents[3]


def anahtar():
    k = os.environ.get("OPENCODE_API_KEY")
    if not k and os.name == "nt":
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as h:
            k = winreg.QueryValueEx(h, "OPENCODE_API_KEY")[0]
    if not k:
        sys.exit("OPENCODE_API_KEY yok")
    return k


def kullanim():
    istek = urllib.request.Request(
        "https://opencode.ai/inference/go/v1/usage",
        headers={"Authorization": f"Bearer {anahtar()}", "User-Agent": "arkipel-orkestra/1.0"},
    )
    with urllib.request.urlopen(istek, timeout=30) as y:
        d = json.load(y).get("usage", {})
    for ad in ("rolling", "weekly", "monthly"):
        m = d.get(ad) or {}
        print(f"{ad:8} %{m.get('percent')}  sıfırlanma {m.get('resetsAt')}")


def kos(is_, prompt, model=None, salt_okur=False):
    model = model or MODELLER[is_]
    if model in YEDEK and go_dolu():
        print(f"[OpenCode Go limiti dolu: {model} yerine {YEDEK[model]}]", file=sys.stderr)
        model = YEDEK[model]
    salt_okur = salt_okur or is_ in SALT_OKUR
    # CLAUDE.md'ler okunmaz: genel ~/.claude/CLAUDE.md kişisel içerik taşıyabilir, modele gitmesin. Depodaki AGENTS.md okunur.
    ortam = {**os.environ, "OPENCODE_API_KEY": anahtar(), "NO_COLOR": "1", "OPENCODE_DISABLE_CLAUDE_CODE_PROMPT": "1"}
    komut = ["opencode", "run", "--standalone", "--archived", "--auto", "-m", model,
             "--title", f"orkestra {is_}", "--file", str(Path(prompt).resolve())]
    if salt_okur:
        komut += ["--agent", "plan"]
    komut.append("Ekteki görevi yap. Bitince yaptığını kısaca yaz: değişen dosyalar, koştuğun komutlar ve sonuçları.")
    bas = time.time()
    # Çıktı akarak yazılır: ajan dakikalarca okuyup düşünebilir, ilerleme dosyada görünsün (bitmeden kesilmesin).
    sys.stdout.flush()
    r = subprocess.run(komut, cwd=KOK, env=ortam, stdout=sys.stdout, stderr=sys.stderr, shell=(os.name == "nt"))
    print(f"[opencode {is_} {model} {time.time() - bas:.0f} sn, çıkış {r.returncode}]", file=sys.stderr)
    if r.returncode != 0 and model in YEDEK and go_dolu():
        print(f"[OpenCode Go limiti doldu: {YEDEK[model]} ile yeniden]", file=sys.stderr)
        return kos(is_, prompt, YEDEK[model], salt_okur)
    return r.returncode


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    a = sys.argv[1:]
    if a[:1] == ["--kullanim"]:
        kullanim()
        sys.exit(0)
    if len(a) < 2 or a[0] not in MODELLER:
        sys.exit(__doc__)
    model = a[a.index("--model") + 1] if "--model" in a else None
    sys.exit(kos(a[0], a[1], model, "--salt-okur" in a))
