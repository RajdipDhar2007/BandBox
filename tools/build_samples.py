"""Builds the instrument packs in public/samples from open recordings (CC0 and CC BY, see CREDITS.md).

    py -3.13 tools/build_samples.py [pack ...]

Each pack is one file: u32 header length, JSON header, then MP3 blobs. Downloads are cached in P:/backline-src/cache.
"""
import json, os, re, struct, subprocess, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

SRC = Path(os.environ.get("BACKLINE_SRC", "P:/backline-src")); CACHE = SRC / "cache"; TREES = SRC / "trees"
OUT = Path(__file__).resolve().parent.parent / "public" / "samples"; OUT.mkdir(parents=True, exist_ok=True)
SR = 44100
REPO = {"rusty": "sfzinstruments/karoryfer.big-rusty-drums", "swirly": "sfzinstruments/karoryfer.swirly-drums", "franken": "sfzinstruments/karoryfer.frankensnare",
        "virt": "sfzinstruments/virtuosity_drums", "drs": "sfzinstruments/DrumGizmo.DRSKit", "mk": "sfzinstruments/DrumGizmo.MuldjordKit", "sal": "sfzinstruments/SalamanderGrandPiano", "rhodes": "sfzinstruments/jlearman.jRhodes3d", "ep": "sfzinstruments/GregSullivan.E-Pianos",
        "gretsch": "sfzinstruments/karoryfer.black-and-green-guitars", "emily": "sfzinstruments/karoryfer.emilyguitar", "shiny": "sfzinstruments/karoryfer.shinyguitar",
        "bbb": "sfzinstruments/karoryfer.black-and-blue-basses", "growly": "sfzinstruments/karoryfer.growlybass", "swag": "sfzinstruments/karoryfer.swagbass", "meat": "sfzinstruments/karoryfer.meatbass",
        "vcsl": "sgossner/VCSL", "vsco": "sgossner/VSCO-2-CE"}
TREE = {k: (v.split("/")[1] if k not in ("vcsl", "vsco") else k.upper()) for k, v in REPO.items()}
_t = {}
def tree(r):
    if r not in _t: _t[r] = [l.rstrip("\n").split("\t")[1] for l in open(TREES / f"{TREE[r]}.txt", encoding="utf8") if re.search(r"\.(wav|flac)$", l.strip(), re.I)]
    return _t[r]
def fetch(r, p):
    f = CACHE / r / re.sub(r"[^\w.\-]", "_", p)
    if not f.exists():
        f.parent.mkdir(parents=True, exist_ok=True)
        u = f"https://raw.githubusercontent.com/{REPO[r]}/HEAD/{urllib.parse.quote(p)}"
        for k in range(4):
            try:
                d = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "sample-builder"}), timeout=60).read(); break
            except Exception as e:
                if k == 3: raise RuntimeError(f"{u}: {e}")
        t = f.with_suffix(f".tmp{os.getpid()}"); t.write_bytes(d); t.replace(f)
    return f
def load(r, p):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", str(fetch(r, p)), "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)
def mp3(x, q, mono):
    a = x.mean(1) if mono else x.ravel()
    return subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1" if mono else "2", "-i", "-", "-c:a", "libmp3lame", "-q:a", str(q), "-f", "mp3", "-"], input=a.astype(np.float32).tobytes(), capture_output=True, check=True).stdout

PC = {"c": 0, "d": 2, "e": 4, "f": 5, "g": 7, "a": 9, "b": 11}
def label(s):
    m = re.search(r"(?:^|[_\-])([A-Ga-g])([#b]?)(-?\d)(?=[_\-. pmf])", s)
    return None if not m else 12 * (int(m[3]) + 1) + PC[m[1].lower()] + {"#": 1, "b": -1, "": 0}[m[2]]
def pitch(x, near):
    """(octave shift, cents) of a recording labelled `near`, by autocorrelation."""
    a = x.mean(1); a = a[int(.12 * SR):int(.12 * SR) + int(.6 * SR)]
    if len(a) < 6000: return None
    a = a - a.mean(); n = 1 << 17; F = np.fft.rfft(a, n); r = np.fft.irfft(F * np.conj(F), n); L = len(a); r = r[:L // 2] / (r[0] + 1e-12) * L / (L - np.arange(L // 2))
    best = []
    for o in (-2, -1, 0, 1, 2):
        lag = SR / (440 * 2 ** ((near + 12 * o - 69) / 12)); lo, hi = int(lag * .965), int(lag * 1.036) + 2
        if hi >= len(r) - 1 or lo < 2: continue
        i = lo + int(np.argmax(r[lo:hi])); d = r[i - 1] - 2 * r[i] + r[i + 1]; f = i + float(np.clip(0 if abs(d) < 1e-9 else .5 * (r[i - 1] - r[i + 1]) / d, -1, 1))
        best.append((o, r[i], 1200 * np.log2(lag / f)))
    if not best: return None
    top = max(b[1] for b in best); ok = [b for b in best if b[1] > .86 * top]; o, v, c = max(ok); return o, c, v
def onset(x):
    e = np.abs(x).max(1); t = max(e.max() * .012, 1e-5); i = int(np.argmax(e > t)); return max(0, i - 40)
def tail(x, db=-62):
    e = np.abs(x).max(1); w = 1024; k = len(e) // w
    if k < 2: return len(x)
    r = e[:k * w].reshape(k, w).max(1); a = np.nonzero(r > e.max() * 10 ** (db / 20))[0]; return min(len(x), (a[-1] + 2) * w) if len(a) else len(x)
def fade(x, s): n = min(len(x), int(s * SR)); x = x.copy(); x[-n:] *= (np.cos(np.linspace(0, np.pi, n)) * .5 + .5)[:, None]; return x
def loop(x, f0):
    """A seamless sustain loop. Returns (audio, start, end)."""
    n = len(x); lo = int(min(.35 * n, 1.0 * SR)); hi = int(n * .86); m = x.mean(1); w = 2048
    if hi - lo < int(.5 * SR): lo = int(.2 * n)
    best = (-9, lo, hi); step = max(1, int(SR / f0 / 2)) if f0 else 100
    for e in np.linspace(hi - int(.25 * (hi - lo)), hi, 8).astype(int):
        ref = m[e - w:e]; re_ = np.sqrt((ref ** 2).mean()) + 1e-9
        hs = range(lo + w, max(lo + w + 1, e - int(.45 * (hi - lo))), max(8, step // 6))
        for s in hs:
            c = m[s - w:s]; q = float((c * ref).mean() / (re_ * (np.sqrt((c ** 2).mean()) + 1e-9))) - .4 * abs(np.log(re_ / (np.sqrt((c ** 2).mean()) + 1e-9)))
            if q > best[0]: best = (q, s, e)
    _, s, e = best; X = min(int(.18 * SR), s - 64, (e - s) // 2); t = np.linspace(0, 1, X)[:, None]; y = x[:e].copy()
    cor = max(0, min(1, best[0])); a, b = np.cos(t * np.pi / 2), np.sin(t * np.pi / 2); k = np.sqrt(1 / np.maximum(1e-6, a * a + b * b + 2 * cor * a * b))
    y[e - X:e] = (x[e - X:e] * a + x[s - X:s] * b) * k
    return np.concatenate([y, y[s:s + int(.12 * SR)]]), s, e
def spread(v, k): v = sorted(v); return v if len(v) <= k else [v[round(i * (len(v) - 1) / (k - 1))] for i in range(k)] if k > 1 else [v[-1]]

# A raw close microphone is all thump: the click of the beater and the snap of the wires only appear in the mix.
# Share of the energy in each band (%) of a drum in a finished rock mix. Each piece gets one fixed equaliser curve towards it.
BANDS = [30, 60, 120, 250, 500, 1000, 2500, 6000, 16000]
TARGET = {"kick": [16, 46, 11, 4, 3, 6, 10, 4], "sn.": [.3, 3, 36, 15, 10, 13, 15, 8], "sn.sidestick": [.1, 1, 14, 14, 12, 34, 18, 7], "tom1": [.3, 6, 58, 13, 5, 6, 8, 3.5], "tom2": [.5, 22, 46, 11, 5, 5.5, 7, 3], "tom3": [1, 48, 25, 8, 4.5, 5, 6, 2.5], "floor1": [8, 48, 20, 7, 4, 5, 6, 2], "floor2": [12, 46, 18, 7, 4, 5, 6, 2]}
def shape(takes, target, k):
    """A minimum-phase filter that moves the average spectrum of these takes towards the target."""
    n = 1 << 14; f = np.fft.rfftfreq(n, 1 / SR); P = sum(np.abs(np.fft.rfft(np.pad(x.mean(1)[:n], (0, max(0, n - len(x)))) / (np.abs(x).max() + 1e-9))) ** 2 for x in takes)
    have = np.array([P[(f >= a) & (f < b)].sum() for a, b in zip(BANDS, BANDS[1:])]); have = have / have.sum() * 100; g = np.zeros(8); mid = np.sqrt(np.array(BANDS[:-1]) * np.array(BANDS[1:]))
    for _ in range(60):
        c = np.interp(np.log(np.maximum(f, 10)), np.log(mid), g); Q = P * 10 ** (c / 10); now = np.array([Q[(f >= a) & (f < b)].sum() for a, b in zip(BANDS, BANDS[1:])]); g += .4 * 10 * np.log10(np.array(target) / (now / now.sum() * 100)); g -= np.average(g, weights=have + 3); g = np.clip(g, -11, [4, 5, 9, 9, 12, 15, 17, 14])
    c = np.interp(np.log(np.maximum(f, 10)), np.log(mid), g) * k; H = 10 ** (np.clip(c, -14, 20) / 20) * np.clip(f / 26, .02, 1) ** 2; ce = np.fft.irfft(np.log(H), n); ce[1:n // 2] *= 2; ce[n // 2 + 1:] = 0; return np.fft.irfft(np.exp(np.fft.rfft(ce)), n)[:4096], g * k
def convolve(x, h): n = 1 << int(np.ceil(np.log2(len(x) + len(h)))); F = np.fft.rfft(h, n)[:, None]; return np.fft.irfft(np.fft.rfft(x, n, axis=0) * F, n, axis=0)[:len(x)]

def kick(y, semis, sub, click):
    """Tune a bass drum and balance its three parts: the low push, the body, and the beater. The beater band is
    lifted only while the beater touches the head, so the quiet tail brings up no hiss."""
    r = 2 ** (semis / 12); n = int(len(y) / r); t = np.arange(n) * r; y = np.stack([np.interp(t, np.arange(len(y)), y[:, c]) for c in range(y.shape[1])], 1)
    N = 1 << int(np.ceil(np.log2(n + 4096))); f = np.fft.rfftfreq(N, 1 / SR); F = np.fft.rfft(y, N, axis=0); part = lambda m: np.fft.irfft(F * m[:, None], N, axis=0)[:n]
    lo = part(1 / (1 + (f / 68) ** 4)); hi = part(1 - 1 / (1 + (f / 1100) ** 4)); at = int(np.abs(y).max(1).argmax()); a = max(0, at - int(.03 * SR)); tm = np.maximum(0, np.arange(n) - at) / SR; hi = hi * np.exp(-tm / .035)[:, None]
    e = lambda x: float((x ** 2).sum()) + 1e-12; gl = gh = 0.
    for _ in range(40):
        z = y + gl * lo + gh * hi; Z = np.abs(np.fft.rfft(z.mean(1), N)) ** 2; T = Z[f > 25].sum(); gl = np.clip(gl + .5 * (sub - Z[(f > 25) & (f < 62)].sum() / T) * 4, 0, 2.2); gh = np.clip(gh + (click - Z[f > 1000].sum() / T) * 12, 0, 30)
    return y + gl * lo + gh * hi

class Pack:
    def __init__(s, name, title, credit, q=4): s.name, s.title, s.credit, s.q, s.z = name, title, credit, q, []; s.mix = 0; s.kick = None
    def add(s, art, r, files, mics=None, note=None, vl=0, rr=0, dur=8, mono=False, mode="hit", fo=.4, cut=-62, tune=True, sides=None):
        """files: one path, or several mic paths with gains `mics`."""
        s.z.append(dict(art=art, r=r, files=[files] if isinstance(files, str) else files, mics=mics, note=note, vl=vl, rr=rr, dur=dur, mono=mono, mode=mode, fo=fo, cut=cut, tune=tune, sides=sides))
    def multi(s, art, r, d, mics, K, R, dur):
        """DrumGizmo kits: folder d holds <hit>-<d>-<mic>.flac, one file per microphone. Hits are sorted by how loud they really are.
        mics: {name: (gain, side)} with side -1 left, 1 right, 0 both; the first is the close microphone."""
        b = f"DrumGizmo/{'DRSKit' if r == 'drs' else 'MuldjordKit'}/Samples/{d}/"; ids = sorted({int(p[len(b):].split("-")[0]) for p in tree(r) if p.startswith(b)}); m0 = list(mics)[0]; assert ids, d
        P = lambda i, m: f"{b}{i}-{d}-{m}.flac"
        with ThreadPoolExecutor(16) as ex: lv = dict(zip(ids, ex.map(lambda i: float(np.sqrt((load(r, P(i, m0))[:int(.25 * SR)] ** 2).mean())), ids)))
        ids.sort(key=lv.get); n = len(ids); K = min(K, max(1, n // 2))
        for k in range(K):
            c = (n - 1) * (k + .5) / K; near = sorted(ids, key=lambda i: abs(ids.index(i) - c))[:R] if k < K - 1 else ids[-R:]
            for j, i in enumerate(near): s.add(art, r, [P(i, m) for m in mics], [g for g, _ in mics.values()], vl=k, rr=j, dur=dur, sides=[q for _, q in mics.values()], fo=min(1.2, dur * .35))
    def drum(s, art, r, d, mics, K, R, dur, mono=True, pat=None, root=""):
        """Every take in folder pattern d ({m} = mic), K velocities x R round robins."""
        m0 = list(mics)[0]; fs = [p for p in tree(r) if p.startswith(d.replace("{m}", m0)) and (not pat or re.search(pat, p))]
        g = {}
        for p in fs:
            v = re.search(r"_v[l]?(\d+)", p); q = re.search(r"_rr(\d+)", p); hv = re.search(r"_(\d+)_(\d+)_rr", p)
            k = int(v[1]) if v else int(hv[1]) if hv else 1; g.setdefault(k, []).append(((int(q[1]) if q else 1), p))
        assert g, (art, d, pat)
        for i, k in enumerate(spread(list(g), K)):
            for j, (_, p) in enumerate(sorted(g[k])[:R]):
                ps, gs = [], []
                for m, gn in mics.items():
                    for a, b in ((f"/{m0}/", f"/{m}/"), (f"{m0}_", f"{m}_")): pass
                    pp = p.replace(f"/{m0}/", f"/{m}/").replace(f"/{m0}_", f"/{m}_").replace("_Mid.", "_Overhead." if m == "oh" else "_Mid.")
                    if pp in set(tree(r)): ps.append(pp); gs.append(gn)
                s.add(art, r, ps, gs, vl=i, rr=j, dur=dur, mono=mono, mode="hit", fo=min(1.2, dur * .35))
    def notes(s, art, r, pat, K=1, R=1, dur=6, mono=False, mode="hit", vre=None, order=None, step=1, tune=True, lo=0, hi=200, durf=None, fo=.5):
        g = {}
        for p in tree(r):
            if not re.search(pat, p): continue
            b = p.split("/")[-1]; n = label(b)
            if n is None or not lo <= n <= hi: continue
            v = re.search(vre, b)[1] if vre and re.search(vre, b) else "1"
            v = order.index(v.lower()) if order and v.lower() in order else int(v) if v.isdigit() else 0
            q = re.search(r"_rr(\d+)", b, re.I); g.setdefault(n, {}).setdefault(v, []).append((int(q[1]) if q else 1, p))
        assert g, (art, pat); keep, last = [], -99
        for n in sorted(g):
            if n - last >= step: keep.append(n); last = n
        for n in keep:
            for i, v in enumerate(spread(list(g[n]), K)):
                for j, (_, p) in enumerate(sorted(g[n][v])[:R]): s.add(art, r, p, note=n, vl=i, rr=j, dur=durf(n) if durf else dur, mono=mono, mode=mode, tune=tune, fo=fo)
    def build(s):
        def one(z):
            xs = [load(z["r"], p) for p in z["files"]]; n = min(map(len, xs)); g = z["mics"] or [1] * len(xs); x = np.zeros((n, 2))
            for i, (a, k) in enumerate(zip(xs, g)):
                a = a[:n]
                if z["sides"] and z["sides"][i]: a = a.copy(); a[:, 0 if z["sides"][i] > 0 else 1] = 0
                if i and float((a.mean(1)[:20000] * x.mean(1)[:20000]).sum()) < 0: a = -a
                x += a * k
            x = x[onset(x):]; p = pitch(x, z["note"]) if z["note"] is not None else None
            return x, p
        with ThreadPoolExecutor(16) as ex: list(ex.map(lambda a: fetch(*a), {(z["r"], p) for z in s.z for p in z["files"]})); got = list(ex.map(one, s.z))
        if s.mix:
            for art in {z["art"] for z in s.z}:
                t = TARGET.get(art) or (TARGET["sn."] if re.match(r"(sn|off)\.(center|edge|rimshot|tight|tightrim|dry|dryrim|flam|buzz|roll)$", art) else None)
                if not t: continue
                ix = [i for i, z in enumerate(s.z) if z["art"] == art]; top = max(s.z[i]["vl"] for i in ix); h, g = shape([got[i][0] for i in ix if s.z[i]["vl"] >= top * .6], t, s.mix); print("  mix", art, np.round(g, 1).tolist())
                for i in ix:
                    y = convolve(got[i][0], h); m = np.abs(y).max() + 1e-9
                    if art == "kick": y = kick(y, *s.kick); y = np.tanh(y / (np.abs(y).max() + 1e-9) * 1.5) / np.tanh(1.5)  # harmonics that small speakers can play
                    got[i] = (y, got[i][1])
        # one octave shift per library folder, by majority
        votes = {}
        for z, (x, p) in zip(s.z, got):
            if p and p[2] > .5: votes.setdefault((z["r"], z["art"]), []).append(p[0])
        shift = {k: max(set(v), key=v.count) for k, v in votes.items()}
        for k in list(shift):
            if k[1] != 's' and (k[0], 's') in shift: shift[k] = shift[(k[0], 's')]
        def two(a):
            z, (x, p) = a; o = {"a": z["art"], "v": z["vl"], "r": z["rr"]}; f0 = None
            if z["note"] is not None:
                n = z["note"] + 12 * shift.get((z["r"], z["art"]), 0); c = p[1] if p and p[0] == shift.get((z["r"], z["art"]), 0) and abs(p[1]) < 55 and p[2] > .6 else 0
                o["n"] = round(n + (c / 100 if z["tune"] else 0), 3); o["k"] = n; f0 = 440 * 2 ** ((n - 69) / 12)
            if z["mode"] == "loop":
                x = x[:int(min(z["dur"], 7) * SR)]; x, a_, b_ = loop(x, f0); o["l"] = [round(a_ / SR, 5), round(b_ / SR, 5)]
            else:
                m = min(tail(x, z["cut"]), int(z["dur"] * SR)); short = m < len(x); x = fade(x[:m], z["fo"] if short and m >= int(z["dur"] * SR) - 2 else .03)
            pk = np.abs(x).max() + 1e-9; w = x[:int(.35 * SR)]; rms = np.sqrt((w ** 2).mean()) + 1e-9
            o["_rms"], o["_pk"] = rms, pk; o["d"] = round(len(x) / SR, 3); return o, mp3(x * (.92 / pk), s.q, z["mono"])
        with ThreadPoolExecutor(16) as ex: res = list(ex.map(two, zip(s.z, got)))
        grp = {}
        for o, _ in res: grp.setdefault((o["a"], o["v"]), []).append(np.log(o["_rms"]))
        off, blob, seen = 0, [], set()
        for o, b in res:
            ref = .7 * np.log(o["_rms"]) + .3 * np.mean(grp[(o["a"], o["v"])]) if "n" in o else np.mean(grp[(o["a"], o["v"])])
            o["g"] = round(float(np.clip(.12 / np.exp(ref) * o["_pk"] / .92, .05, 6)), 4); del o["_rms"], o["_pk"]; o["o"], o["b"] = off, len(b); off += len(b); blob.append(b)
        h = json.dumps({"name": s.name, "title": s.title, "credit": s.credit, "zones": retune([o for o, _ in res], s.name)}, separators=(",", ":")).encode(); h += b" " * (-len(h) % 4)
        (OUT / f"{s.name}.pack").write_bytes(struct.pack("<I", len(h)) + h + b"".join(blob))
        sec = sum(o["d"] for o, _ in res); arts = {}
        for o, _ in res: arts[o["a"]] = arts.get(o["a"], 0) + 1
        return f"{s.name}: {len(res)} takes, {sec:.0f}s, {(off+len(h))/1e6:.1f}MB shift={ {k[1]: v for k, v in shift.items() if v} } {arts}"

KARO = "Karoryfer Samples (CC0)"; VERS = "Versilian Studios (CC0)"
def studio():
    """The main kit: one drummer, one room, thirteen microphones. The pieces that kit lacks come from the 24 inch kit."""
    p = Pack("kit-studio", "Studio rock kit", f"DRSKit and MuldjordKit (Lars Muldjord), DrumGizmo.org (CC BY 4.0), with Big Rusty Drums and Swirly Drums, {KARO}, and Virtuosity Drums, {VERS}", 4)
    p.mix = 1; p.kick = (-3.5, .2, .15); air = lambda oh, amb: {"OHL": (oh, -1), "OHR": (oh, 1), "AmbL": (amb, -1), "AmbR": (amb, 1)}
    p.multi("kick", "drs", "Kdrum_with_contact", {"Kdrum_front": (1, 0), "Kdrum_back": (.8, 0), **air(.5, .55)}, 6, 4, 1.4)
    p.multi("sn.center", "drs", "Snare", {"Snare_top": (1, 0), "Snare_bottom": (.45, 0), **air(.9, .7)}, 8, 4, 1.5)
    p.multi("sn.sidestick", "drs", "Snare_rim", {"Snare_top": (1, 0), **air(.9, .7)}, 4, 3, 1.1)
    for i in (1, 2, 3): p.multi(("tom1", "tom3", "floor1")[i - 1], "drs", f"Tom{i}", {f"Tom{i}": (1, 0), **air(.8, .6)}, 5, 4, 2.6)
    for a, d in (("tom2", "Tom2"), ("floor2", "Tom4")): p.multi(a, "mk", d, {d: (1, 0), **air(.8, .6)}, 4, 3, 2.6)
    for a, d, K, R, t in (("tight", "Hihat_closed", 5, 4, 1), ("tightedge", "Hihat_closed_shank", 4, 4, 1), ("quarter", "Hihat_semi_open", 4, 4, 2.4), ("open", "Hihat_open_tip", 4, 3, 4.2), ("openedge", "Hihat_open", 4, 3, 4.6), ("pedal", "Hihat_foot", 3, 3, .9)): p.multi("hh." + a, "drs", d, {"Hihat": (.7, 0), **air(1, .55)}, K, R, t)
    for a, d, K, R, t in (("crash1", "Crash_left_shank", 4, 3, 6), ("crash1.bow", "Crash_left_tip", 3, 3, 5)): p.multi(a, "drs", d, {"OHL": (1, -1), "OHR": (1, 1), "AmbL": (.6, -1), "AmbR": (.6, 1)}, K, R, t)
    for a, d, K, R, t in (("ride.bow", "Ride_tip", 4, 3, 5), ("ride.bell", "Ride_shank_bell", 4, 3, 4), ("ride.edge", "Ride_shank", 4, 3, 6), ("ride2.bow", "Ride_tip_chain", 3, 3, 5), ("ride2.bell", "Ride_tip_bell_chain", 3, 2, 3.5)): p.multi(a, "drs", d, {"Ride": (.7, 0), **air(1, .55)}, K, R, t)
    S = "Samples/"; c = {"oh": 1, "cl": .5}; sn = {"top": 1, "btm": .45, "oh": .8}
    for a, d, K, R in (("rimshot", "rimshot", 4, 3), ("rim", "rc", 3, 2), ("shell", "sc", 2, 1)): p.drum("sn." + a, "rusty", S + f"snare_14/{d}/{{m}}/", sn, K, R, 1.1, False)
    for a, d, D in (("crash2", "crash_sizzle_17/cr", 5.5), ("crash2.bell", "crash_sizzle_17/bl", 3), ("crash2.bow", "crash_sizzle_17/rd", 3.5), ("china", "china_18/cn", 4), ("ride2.edge", "ride_sizzle_19/ed", 5.5), ("stack", "stack_3_layer/ed", 1.5), ("stack.mid", "stack_3_layer/mid", 1.5)): p.drum(a, "rusty", S + d + "/{m}/", c, 3, 2, D, False)
    for a, D in (("buzz", 1.1), ("flam", 1.1), ("roll", 3)): p.drum("sn." + a, "virt", S + "{m}/snare/", {"mid": .5, "oh": .6, "snaremic": .8}, 3 if a != "roll" else 1, 2, D, True, "_" + a)
    p.drum("hh.splash", "rusty", S + "hihat_14/footspl/{m}/", c, 2, 2, 3.5, False); p.drum("tomrim", "rusty", S + "tom_14/rc/{m}/", {"oh": 1}, 3, 2, .8); p.drum("floorrim", "rusty", S + "tom_18/rc/{m}/", {"oh": 1}, 3, 2, .8)
    p.drum("splash", "swirly", S + "splash/", {"": 1}, 4, 2, 2.6, False)
    return p
def rock():
    p = Pack("kit-rock", "Rust 24 rock kit", f"Big Rusty Drums and Swirly Drums, {KARO}", 4); S = "Samples/"
    p.mix = .9; p.kick = (0, .24, .1); k = {"kick": 1, "oh": .7, "sn": .25}; sn = {"top": 1, "btm": .45, "oh": .8}; t = {"oh": 1, "sn": .35}; c = {"oh": 1, "cl": .5}
    p.drum("kick", "rusty", S + "kick_24/kick/{m}/", k, 5, 3, 1.1)
    for a, d, K, R in (("center", "center", 5, 3), ("edge", "edge", 4, 2), ("rimshot", "rimshot", 4, 2), ("sidestick", "sidestick", 3, 2), ("rim", "rc", 3, 2), ("shell", "sc", 2, 1), ("tight", "tcenter", 4, 2), ("tightrim", "trimshot", 3, 2), ("tightside", "tsidestick", 3, 1), ("dry", "pcenter", 4, 2), ("dryrim", "primshot", 3, 2)):
        p.drum("sn." + a, "rusty", S + f"snare_14/{d}/{{m}}/", sn, K, R, 1.1)
    for a, d in (("tom1", "tom_vhi"), ("tom2", "tom_mhi")): p.drum(a, "swirly", S + d + "/", {"": 1}, 4, 2, 1.7)
    for a, d in (("tom3", "tom_15"), ("floor1", "tom_18"), ("floor2", "tom_22")): p.drum(a, "rusty", S + d + "/center/{m}/", t, 4, 2, 2.1)
    p.drum("tomrim", "rusty", S + "tom_14/rc/{m}/", {"oh": 1}, 3, 2, .8); p.drum("floorrim", "rusty", S + "tom_18/rc/{m}/", {"oh": 1}, 3, 2, .8)
    for a, d, K, R, D in (("tight", "tc", 4, 3, .8), ("tightedge", "tc_s", 4, 2, .8), ("closed", "cl", 4, 2, .9), ("closededge", "cl_s", 3, 2, .9), ("loose", "lc", 4, 2, 1.6), ("looseedge", "lc_s", 3, 2, 1.6), ("quarter", "qo", 3, 2, 2.2), ("quarteredge", "qo_s", 3, 2, 2.2), ("half", "ho", 3, 2, 3), ("open", "open", 4, 2, 4.2), ("pedal", "chik", 3, 2, .8), ("splash", "footspl", 2, 2, 3.5)):
        p.drum("hh." + a, "rusty", S + f"hihat_14/{d}/{{m}}/", c, K, R, D, False)
    for a, d, D in (("crash1", "crash_17/cr", 5.5), ("crash2", "crash_sizzle_17/cr", 5.5), ("china", "china_18/cn", 4), ("ride.bow", "ride_22/rd", 5), ("ride.bell", "ride_22/bl", 4), ("ride.edge", "ride_22/ed", 6), ("ride2.bow", "ride_sizzle_19/rd", 5), ("ride2.bell", "ride_sizzle_19/bl", 3.5), ("ride2.edge", "ride_sizzle_19/ed", 5.5), ("crash2.bell", "crash_sizzle_17/bl", 3), ("crash2.bow", "crash_sizzle_17/rd", 3.5), ("stack", "stack_3_layer/ed", 1.5), ("stack.mid", "stack_3_layer/mid", 1.5)):
        p.drum(a, "rusty", S + d + "/{m}/", c, 4 if a in ("crash1", "ride.bow", "ride.bell") else 3, 2, D, False)
    for a, d in (("crash1", "crash_17"), ("crash2", "crash_sizzle_17"), ("china", "china_18"), ("ride", "ride_22"), ("ride2", "ride_sizzle_19")): p.drum(a + ".choke", "rusty", S + d + "/choke/{m}/", c, 1, 2, 1.5, False)
    p.drum("splash", "swirly", S + "splash/", {"": 1}, 4, 2, 2.6, False)
    return p
def soft(kind):
    b = kind == "brush"; p = Pack("kit-" + kind, "Brushes" if b else "Mallets", f"Big Rusty Drums, {KARO}", 4); S = "Samples/"; sn = {"top": 1, "btm": .45, "oh": .8}; t = {"oh": 1, "sn": .35}; c = {"oh": 1, "cl": .5}
    p.drum("sn.center", "rusty", S + f"snare_14/{kind}/{{m}}/", sn, 5, 2, 1.1)
    for a, d in (("tom2", "tom_14"), ("tom3", "tom_15"), ("floor1", "tom_18"), ("floor2", "tom_22")): p.drum(a, "rusty", S + f"{d}/{kind}/{{m}}/", t, 3, 2, 1.9)
    if b:
        for a, d, D in (("tight", "tc_brush", .8), ("closed", "cl_brush", .8), ("loose", "lc_brush", 1.4), ("quarter", "qo_brush", 2), ("half", "ho_brush", 2.6), ("open", "open_brush", 3.6)): p.drum("hh." + a, "rusty", S + f"hihat_14/{d}/{{m}}/", c, 3, 1, D, False)
        p.drum("sn.stir", "rusty", S + "snare_14/bstir/{m}/", sn, 1, 4, 3)
    for a, d in (("crash1", "crash_17"), ("crash2", "crash_sizzle_17"), ("china", "china_18"), ("ride.bow", "ride_22"), ("ride2.bow", "ride_sizzle_19")): p.drum(a, "rusty", S + f"{d}/{kind}/{{m}}/", c, 3, 1, 5, False)
    return p
def jazz():
    p = Pack("kit-jazz", "Virtuosity jazz kit", f"Virtuosity Drums, {VERS} and Karoryfer Samples", 4); p.mix = .55; p.kick = (0, .06, .07); S = "Samples/"; m = {"mid": .7, "oh": .7}
    def d(a, f, pat, K, R, D, mics=None, mono=False): p.drum(a, "virt", S + "{m}/" + f + "/", mics or m, K, R, D, mono, pat)
    d("kick", "kick", "snon", 4, 2, 1.2, {"mid": .5, "oh": .4, "kickmic": 1}, True)
    q = {"mid": .5, "oh": .6, "snaremic": .8}
    for a, x, K, R in (("center", "_center", 6, 2), ("edge", "_offcenter", 5, 2), ("rimshot", "_rimshot", 4, 1), ("sidestick", "_crossstick", 4, 1), ("buzz", "_buzz", 3, 1), ("flam", "_flam", 3, 1), ("roll", "_roll", 1, 3)): d("sn." + a, "snare", x, K, R, 3 if a == "roll" else 1.1, q, True)
    for a, x in (("center", "_center"), ("edge", "_offcenter"), ("sidestick", "_crossstick")): d("off." + a, "snareoff", x, 5, 1, 1.1, q, True)
    d("tom2", "htom", "_center", 5, 2, 1.8, None, True); d("floor1", "ltom", "_center", 5, 2, 2, None, True); d("tomrim", "ltom", "_crossstick", 4, 1, .8, None, True)
    for a, x, D in (("tight", "_closed", .8), ("quarter", "_34", 1.6), ("half", "_half", 2.4), ("open", "_open", 4), ("pedal", "_pedal", .8), ("splash", "_splash", 3)): d("hh." + a, "hh", x, 4, 2, D)
    d("crash1", "crash", "_crash_vl", 3, 2, 5); d("crash2", "crash", "_sizzle", 3, 2, 5); d("ride.bow", "ride", "ride_ride", 3, 2, 5); d("ride.bell", "ride", "ride_bell", 3, 2, 4); d("ride2.bow", "flatride", "flatride_ride", 3, 2, 4); d("ride2.edge", "flatride", "flatride_crash", 1, 2, 5)
    return p
def china():
    """One bright, trashy China for every kit: ten hits of a metal drummer's cymbal."""
    p = Pack("kit-china", "China cymbal", "MuldjordKit (Lars Muldjord), DrumGizmo.org (CC BY 4.0)", 3)
    p.multi("china", "mk", "China", {"OHL": (1, -1), "OHR": (1, 1), "AmbL": (.5, -1), "AmbR": (.5, 1)}, 4, 3, 3.4)
    return p
def snares():
    p = Pack("kit-snares", "Snare collection", f"Frankensnare, {KARO}", 4)
    for a, f in (("s10", "10_basic"), ("s12", "12_basic"), ("s13", "13b_basic"), ("s16", "16_basic")): p.drum(a, "franken", f"Samples/{f}/{{m}}/", {"top": 1, "btm": .5, "oh": .7}, 5, 2, 1.1)
    p.drum("s13.rimshot", "franken", "Samples/13b_rimshot/{m}/", {"top": 1, "btm": .5, "oh": .7}, 3, 2, 1); return p
def perc():
    p = Pack("perc", "Percussion", f"Virtuosity Drums and VCSL, {VERS}", 4); m = {"mid": .7, "oh": .6}
    for a, d, x, K, R, D in (("cowbell", "cowbell", "", 3, 2, .9), ("agogohi", "agogo", "High", 2, 2, 1.2), ("agogolo", "agogo", "Low", 2, 2, 1.2), ("bongohi", "bongoh", "", 3, 2, .7), ("bongolo", "bongol", "", 3, 2, .8), ("conga", "conga", "HitN", 3, 2, 1), ("tumba", "tumba", "", 3, 2, 1.1), ("claves", "claves", "", 3, 1, .5), ("triangle", "triangle", "Hit_", 2, 1, 3), ("trimute", "triangle", "HitM", 1, 2, .6), ("vibraslap", "vibraslap", "", 2, 1, 1.8), ("shaker", "shaker", "1U", 1, 3, .5), ("shakerdn", "shaker", "1D", 1, 3, .5), ("tambourine", "tambourine", "", 1, 4, .8), ("cabasa", "cabasa", "", 2, 2, .5), ("guiro", "guiro", "", 1, 3, .9), ("sleigh", "sleighbells", "", 1, 3, 1), ("belltree", "belltree", "", 1, 2, 4)):
        p.drum(a, "virt", f"Samples/perc/{{m}}/{d}/", m, K, R, D, False, x or None)
    for a, x in (("timbalehi", "timb13"), ("timbalelo", "timb14")): p.drum(a, "virt", "Samples/perc/oh/timbales/", {"oh": 1}, 3, 2, 1.4, False, x)
    for a, x in (("blockhi", "_hi_"), ("blocklo", "_lo_")): p.drum(a, "virt", "Samples/perc/oh/woodblock/", {"oh": 1}, 3, 2, .6, False, x)
    I = "Idiophones/Struck Idiophones/"
    p.drum("clap", "vcsl", I + "Claps/", {"": 1}, 1, 5, .7, False, "/Clap_"); p.drum("gong", "vcsl", I + "Gong 1/", {"": 1}, 1, 1, 7, False, "gong_f.wav"); p.drum("cajon", "vcsl", I + "Cajon/", {"": 1}, 1, 2, .8, False, "hit1_f_"); p.drum("cajonslap", "vcsl", I + "Cajon/", {"": 1}, 1, 2, .6, False, "hit3_f_")
    return p
def grand():
    p = Pack("grand", "Concert grand", "Salamander Grand Piano V3 by Alexander Holm (CC BY 3.0)", 4)
    D = lambda n: float(np.interp(n, [21, 45, 60, 76, 96, 108], [7.5, 6.5, 5.5, 3.6, 2, 1.3]))
    p.notes("s", "sal", r"Samples/[A-G]#?\dv(2|6|10|14)\.flac", 4, 1, vre=r"v(\d+)", tune=False, durf=D, fo=1.6)
    p.notes("rel", "sal", r"harmS[A-G]#?\d\.flac", 1, 1, 2, tune=False)
    for i in (20, 32, 44, 56, 68): p.add("thump", "sal", f"Samples/rel{i}.flac", rr=i // 12 - 1, dur=.5)
    for a in ("D", "U"):
        for i in (1, 2): p.add("ped" + a, "sal", f"Samples/pedal{a}{i}.flac", rr=i - 1, dur=1.5)
    return p
def keys(name, title, cred, *a, q=4, **k): p = Pack(name, title, cred, q); p.notes("s", *a, **k); return p
def salabel():
    pass
_label = label
def label(s):   # noqa  Salamander and the electric pianos write notes without separators
    m = re.match(r"(?:harm[SL])?([A-G])(#?)(\d)(?:v\d+)?\.flac$", s) or re.match(r"([a-g])(b?)(\d)(?:pp|mp|f|ff)\.flac$", s)
    if m: return 12 * (int(m[3]) + 1) + PC[m[1].lower()] + {"#": 1, "b": -1, "": 0}[m[2]]
    m = re.match(r"(?:A_)?(\d{3})_*-?_?[A-G]#?\d", s)
    if m: return int(m[1])
    m = re.search(r"_?([A-G])(#?)(\d)[_\-]?(?:loud|medium|quiet)?\d*\.wav$", s)
    return _label(s) if _label(s) is not None or not m else 12 * (int(m[3]) + 1) + PC[m[1].lower()] + (m[2] == "#")
def retune(zones, name):
    """Hand corrections, measured by listening to the finished packs: n is the pitch a take really has."""
    for z in zones:
        if z["a"] != "s": continue
        if name == "bass-flat" and z["n"] < 41: z["n"] = round(z["n"] - (.2 if z["n"] < 30 else .2 - (z["n"] - 30) * .014), 3)
        if name == "bass-upright": z["n"] = round(z["n"] + (.17 if 44.5 < z["n"] < 45.2 else .1 if 41.8 < z["n"] < 41.96 else 0), 3)
    return zones
def guitar(name, title, r, pat, vre, order, K, R, extra=(), dur=7, step=3):
    p = Pack(name, title, KARO, 4); D = lambda n: float(np.interp(n, [40, 60, 80, 90], [dur, dur * .85, dur * .5, 2.2]))
    p.notes("s", r, pat, K, R, vre=vre, order=order, mono=True, step=step, durf=lambda n: D(n if n >= 40 else n + 12), fo=1.5)
    for a, pt, RR, du in extra:
        if re.search(r"NOTE", a): p.notes(a.replace("NOTE", ""), r, pt, 1, RR, du, mono=True, step=step)
        else: p.drum(a, r, "", {"": 1}, 1, RR, du, True, pt)
    return p
V = "Idiophones/Struck Idiophones/"; Z = "Chordophones/Zithers/"
PACKS = {
 "kit-studio": studio, "kit-rock": rock, "kit-brush": lambda: soft("brush"), "kit-mallet": lambda: soft("mallet"), "kit-jazz": jazz, "kit-snares": snares, "kit-china": china, "perc": perc, "grand": grand,
 "rhodes": lambda: keys("rhodes", "Stage electric piano", "jRhodes3d by Jeff Learman (CC BY)", "rhodes", r"jRhodes3d-mono/", K=5, R=1, vre=r"_(\d)\.flac", mono=True, dur=7, tune=False, fo=1.5),
 "wurli": lambda: keys("wurli", "Reed electric piano", "Wurlitzer EP200 by Greg Sullivan (CC BY 3.0)", "ep", r"Wurlitzer.*flac", K=4, vre=r"(pp|mp|ff|f)\.flac", order=["pp", "mp", "f", "ff"], mono=True, dur=6),
 "cp80": lambda: keys("cp80", "Electric grand", "Yamaha CP80 by Greg Sullivan (CC BY 3.0)", "ep", r"CP80/Samples", K=3, vre=r"-(PP|MP|FF|F)\.", order=["pp", "mp", "f", "ff"], mono=True, dur=6),
 "upright": lambda: keys("upright", "Pub upright", f"VCSL, {VERS}", "vcsl", Z + "Upright Piano, Knight/Sustains", K=2, vre=r"_vl(\d)", dur=5.5, step=3, fo=1.4),
 "harpsi": lambda: keys("harpsi", "Harpsichord", f"VCSL, {VERS}", "vcsl", Z + "Harpsichord, English/Sustains/Normal", dur=5, step=2, mono=True),
 "pipes": lambda: keys("pipes", "Pipe organ", f"VCSL, {VERS}", "vcsl", "Pipe Organ/Loud/", mode="loop", dur=6),
 "fm": lambda: keys("fm", "FM electric piano", f"VCSL, {VERS}", "vcsl", "TX81Z/FM Piano", K=2, vre=r"_vl(\d)", dur=4.5, mono=True),
 "vibes": lambda: keys("vibes", "Vibraphone", f"VCSL, {VERS}", "vcsl", V + "Vibraphone/Soft", K=2, vre=r"_v(\d)", dur=6),
 "marimba": lambda: keys("marimba", "Marimba", f"VCSL, {VERS}", "vcsl", V + "Marimba/", K=3, vre=r"_(soft|med|loud)_", order=["soft", "med", "loud"], dur=2.5),
 "glock": lambda: keys("glock", "Glockenspiel", f"VCSL, {VERS}", "vcsl", V + "Glockenspiel/", K=2, vre=r"_(soft|medium|loud)_", order=["soft", "medium", "loud"], dur=3.5),
 "xylo": lambda: keys("xylo", "Xylophone", f"VCSL, {VERS}", "vcsl", V + "Xylophone/Medium", K=2, vre=r"_(pp|ff)_", order=["pp", "ff"], dur=1.5),
 "bells": lambda: keys("bells", "Tubular bells", f"VCSL, {VERS}", "vcsl", V + "Tubular Bells 1/", K=2, vre=r"_(pp|p|f|ff|fff)_", order=["pp", "p", "f", "ff", "fff"], dur=6),
 "harp": lambda: keys("harp", "Concert harp", f"VCSL, {VERS}", "vcsl", "Concert Harp/", K=2, vre=r"_(mf|f)\d", order=["mf", "f"], dur=4),
 "kalimba": lambda: keys("kalimba", "Kalimba", f"VCSL, {VERS}", "vcsl", "Kalimba, Kenya/", dur=2.5, step=1),
 "harmonica": lambda: keys("harmonica", "Harmonica", f"VCSL, {VERS}", "vcsl", "Special20-C/Sustains/Normal", mode="loop", dur=5, mono=True),
 "sax": lambda: keys("sax", "Tenor saxophone", f"VCSL, {VERS}", "vcsl", "Tenor Saxophone/Vibrato", mode="loop", dur=5, mono=True),
 "flute": lambda: keys("flute", "Flute", f"VSCO 2 CE, {VERS}", "vsco", "Flute/susvib", mode="loop", dur=5, mono=True),
 "clarinet": lambda: keys("clarinet", "Clarinet", f"VSCO 2 CE, {VERS}", "vsco", "Clarinet/susLong", K=2, vre=r"_v(\d)", mode="loop", dur=5, mono=True),
 "pizz": lambda: keys("pizz", "Pizzicato strings", f"VSCO 2 CE, {VERS}", "vsco", r"Violin Section/Pizz", K=2, R=2, vre=r"_v(\d)", dur=1.6),
}
def strings():
    p = Pack("strings", "String section", f"VSCO 2 CE, {VERS}", 4)
    p.notes("cello", "vsco", "Cello Section/susvib", 2, 1, 6, vre=r"_v(\d)", mode="loop"); p.notes("violin", "vsco", "Violin Section/susVib", 2, 1, 6, vre=r"_v(\d)", mode="loop"); return p
def brass():
    p = Pack("brass", "Brass section", f"VSCO 2 CE, {VERS}", 4)
    p.notes("trombone", "vsco", "Tenor Trombone/sus", 2, 1, 5, vre=r"_v(\d)", mode="loop", mono=True); p.notes("trumpet", "vsco", "Trumpet/sus/", 2, 1, 5, vre=r"_v(\d)", mode="loop", mono=True); return p
DY = ["pp", "p", "mp", "mf", "f", "ff", "fff"]; dyn = r"_(pp|p|mp|mf|fff|ff|f)_rr"
PACKS |= {"strings": strings, "brass": brass,
 "gtr-gretsch": lambda: guitar("gtr-gretsch", "Hollow-body electric", "gretsch", "green/ord/", dyn, DY, 3, 2, (("NOTEhammer", "green/hammer/", 1, 3), ("NOTEmute", "green/stac/", 2, 1.2), ("NOTErel", "green/rel/", 1, .5))),
 "gtr-emily": lambda: guitar("gtr-emily", "Humbucker electric", "emily", "notes/", dyn, DY, 4, 2, (("NOTErel", "release/", 1, .5), ("scratch", r"noises/muted[1-5]_", 5, .5), ("squeak", "noises/fingering", 4, .6), ("rest", "noises/pickrest", 3, .4)), step=2),
 "gtr-acoustic": lambda: guitar("gtr-acoustic", "Acoustic archtop", "shiny", "acoustic/[a-g]b?\\d_vl", r"_vl(\d)", None, 4, 2, (("NOTErel", "acoustic/.*release", 1, .5), ("scratch", "acoustic/mute_strings1", 4, .5), ("body", "acoustic/perc_1", 3, .6)), step=2),
 "bass-jazz": lambda: guitar("bass-jazz", "Jazz bass, roundwound", "growly", "sustain/", dyn, DY, 4, 2, (("NOTEmute", "staccato/", 2, .9), ("NOTErel", "release/", 1, .5), ("scratch", "scrape/scrape_1", 3, 1)), step=2),
 "bass-modern": lambda: guitar("bass-modern", "Modern bass, picked", "bbb", "darkblack/reg/", dyn, DY, 4, 2, (("NOTEghost", "ghost/.*_f_", 2, .6), ("NOTEmute", "stac/", 2, .9)), step=4),
 "bass-flat": lambda: guitar("bass-flat", "Flatwound bass", "swag", r"notes/[a-g]b?\d_(p|f|fff)_", dyn, DY, 3, 2, (("NOTErel", "release/", 1, .5), ("slapnoise", "mutedslap", 4, .5)), step=2),
 "bass-upright": lambda: guitar("bass-upright", "Upright bass", "meat", "pizz/[a-g]b?\\d_vl", r"_vl(\d)", None, 3, 2, (), 5, 3)}
if __name__ == "__main__":
    want = [a for a in sys.argv[1:]] or list(PACKS)
    for n in want:
        try: print(PACKS[n]().build(), flush=True)
        except Exception as e: print(f"!! {n}: {type(e).__name__} {e}", flush=True)
