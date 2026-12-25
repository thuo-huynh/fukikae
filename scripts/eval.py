import sys, io, json, os, time, subprocess, unicodedata, re, difflib
import numpy as np
SR = 16000
PREC = sys.argv[1].endswith("-u8"); sys.argv[1] = sys.argv[1].removesuffix("-u8")
what, D = sys.argv[1], sys.argv[2]
what_long = sys.argv[3] == "pod"

def norm(s):
    s = re.sub(r"\([FD] ?([^)]*)\)", "", s); s = re.sub(r"\(\? ?([^)]*)\)", r"\1", s)
    s = unicodedata.normalize("NFKC", s).casefold()
    return "".join(c for c in s if unicodedata.category(c)[0] in "LN" or c in "ー々")

# ---------- test recording: real clips with known times, pauses, and music between scenes
def load_clips(parquet, n, seed):
    import pyarrow.parquet as pq, soundfile as sf
    t = pq.read_table(parquet)
    cols = t.column_names
    tc = next(c for c in ("transcription", "text", "sentence") if c in cols)
    rng = np.random.default_rng(seed)
    out = []
    for i in rng.permutation(t.num_rows):
        r = t.slice(int(i), 1).to_pylist()[0]
        a, sr = sf.read(io.BytesIO(r["audio"]["bytes"]), dtype="float32")
        if a.ndim > 1: a = a.mean(1)
        if sr != SR:
            m = int(len(a) * SR / sr); a = np.interp(np.arange(m) * sr / SR, np.arange(len(a)), a).astype("float32")
        if 1.0 < len(a) / SR < (30 if what_long else 15) and len(norm(r[tc])) >= 4: out.append((a, r[tc]))
        if len(out) == n: break
    return out

def music(sec, k):
    t = np.arange(int(sec * SR)) / SR
    y = np.zeros_like(t)
    for b in range(int(sec * 2)):
        s = b / 2; m = t >= s; e = np.exp(-3 * (t[m] - s))
        for f in [(262, 330, 392), (220, 262, 330), (175, 220, 262), (196, 247, 294)][(b // 4 + k) % 4]:
            y[m] += 0.05 * e * np.sin(2 * np.pi * f * (1 + b % 3) * (t[m] - s))
    return y.astype("float32") + np.random.default_rng(k).normal(0, 0.004, len(t)).astype("float32")

def build(name, parquet, n):
    rng = np.random.default_rng(7); parts, refs, gaps, at = [], [], [], 0
    def put(a):
        nonlocal at; parts.append(a); at += len(a)
    for i, (a, text) in enumerate(load_clips(parquet, n, 3)):
        if i % 8 == 0:
            g = music(9, i) if i % 16 == 0 else rng.normal(0, 0.001, 9 * SR).astype("float32")
            gaps.append((at / SR, (at + len(g)) / SR)); put(g)
        a = a * min(4, 0.08 / (np.sqrt((a ** 2).mean()) + 1e-6)); a = np.clip(a, -1, 1)
        refs.append((at / SR, (at + len(a)) / SR, text)); put(a.astype("float32"))
        put(rng.normal(0, 0.001, int(rng.uniform(.2, .8) * SR)).astype("float32"))
    return name, np.concatenate(parts), refs, gaps

# ---------- scoring; pieces = [(text, start, end)]
FILL = re.compile("えーっと|えーと|えっと|あのー|あのう|あの|うーん|んー|うん|えー|まあ|まー")
def plain(chars):  # fillers go from the whole text, on both sides alike
    text = "".join(c for c, _, _ in chars); keep = [True] * len(text)
    for m in FILL.finditer(text): keep[m.start():m.end()] = [False] * (m.end() - m.start())
    return [c for c, k in zip(chars, keep) if k]
def score(tag, pieces, refs, gaps, secs, wall):
    raw = [(c, s, e) for t, s, e in pieces for c in norm(t)]
    print("HYP", name, "".join(c for c, _, _ in raw)); print("REF", name, "".join(norm(t) for _, _, t in refs))
    score_(tag + " raw", raw, [c for _, _, t in refs for c in norm(t)], refs, gaps, secs, wall)
    score_(tag + " nofill", plain(raw), [c for c, _, _ in plain([(c, 0, 0) for _, _, t in refs for c in norm(t)])], refs, gaps, secs, wall)
def score_(tag, hyp, R, refs, gaps, secs, wall):
    H = [c for c, _, _ in hyp]
    n, m = len(R), len(H)
    d = np.zeros((n + 1, m + 1), np.int32); d[0] = np.arange(m + 1); d[:, 0] = np.arange(n + 1)
    Ha = np.array([ord(c) for c in H]); idx = np.arange(m + 1)
    for i in range(1, n + 1):
        x = np.minimum(d[i-1, 1:] + 1, d[i-1, :-1] + (Ha != ord(R[i-1])))
        row = np.concatenate([[i], x]); d[i] = np.minimum.accumulate(row - idx) + idx
    i, j, ops, match = n, m, dict(sub=0, ins=0, dele=0), {}
    while i or j:
        if i and j and d[i, j] == d[i-1, j-1] + (R[i-1] != H[j-1]):
            if R[i-1] == H[j-1]: match[i-1] = j-1
            else: ops["sub"] += 1
            i, j = i-1, j-1
        elif j and d[i, j] == d[i, j-1] + 1: ops["ins"] += 1; j -= 1
        else: ops["dele"] += 1; i -= 1
    starts, k = [], 0
    for s, e, t in refs:
        L = len(norm(t)); hit = [q for q in range(k, k + min(2, L)) if q in match]
        if hit: starts.append(hyp[match[hit[0]]][1] - s)
        k += L
    a = np.abs(starts) if starts else np.array([9.])
    ghost = sum(1 for c, s, e in hyp if any(gs + .3 < (s + e) / 2 < ge - .3 for gs, ge in gaps))
    print(f"RESULT {tag} cer={d[n,m]/n:.3f} sub={ops['sub']/n:.3f} ins={ops['ins']/n:.3f} del={ops['dele']/n:.3f} "
          f"ghost_chars={ghost} start_err_median={np.median(a):.2f}s p90={np.quantile(a,.9):.2f}s speed={secs/wall:.2f}x_realtime wall={wall:.0f}s audio={secs:.0f}s", flush=True)

# ---------- Whisper through whisper-cli
def whisper(tag, wav, args):
    t = time.time(); subprocess.run([f"{D}/wcpp/build/bin/whisper-cli", "-l", "ja", "-t", "4", "-f", wav, "-ojf", "-of", "/tmp/o", "-np", *args], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    wall = time.time() - t
    j = json.loads(open("/tmp/o.json", "rb").read().decode("utf-8", "replace"))
    segs = [(s["text"], s["offsets"]["from"] / 1000, s["offsets"]["to"] / 1000) for s in j["transcription"]]
    pieces = []
    for t_, s, e in segs:  # share the segment's time out over its characters
        L = max(1, len(t_)); pieces += [(c, s + (e - s) * i / L, s + (e - s) * (i + 1) / L) for i, c in enumerate(t_)]
    return pieces, segs, wall

# ---------- Cohere Transcribe 2
def mel_filters():
    f2m = lambda f: np.where(f < 1000, f * 3 / 200, 15 + np.log(np.maximum(f, 1e-9) / 1000) / (np.log(6.4) / 27))
    m2f = lambda m: np.where(m < 15, m * 200 / 3, 1000 * np.exp((m - 15) * np.log(6.4) / 27))
    p = m2f(np.linspace(f2m(np.array(0.)), f2m(np.array(8000.)), 130)); f = np.arange(257) * SR / 512
    up = (f[None] - p[:-2, None]) / (p[1:-1] - p[:-2])[:, None]; dn = (p[2:, None] - f[None]) / (p[2:] - p[1:-1])[:, None]
    return np.maximum(0, np.minimum(up, dn)) * (2 / (p[2:] - p[:-2]))[:, None]
MF = mel_filters()
def features(a):
    T = len(a) // 160; x = np.concatenate([a[:1], a[1:] - 0.97 * a[:-1]]); x = np.pad(x, 256)
    w = np.zeros(512); w[56:456] = 0.5 - 0.5 * np.cos(2 * np.pi * np.arange(400) / 399)
    fr = np.lib.stride_tricks.sliding_window_view(x, 512)[::160][:T] * w
    y = np.log((np.abs(np.fft.rfft(fr, axis=1)) ** 2) @ MF.T + 2 ** -24)
    return ((y - y.mean(0)) / (y.std(0, ddof=1) + 1e-5)).astype("float32")

def chunks(a, longest=28, gap=1.5, thr=0.5, pad=200, sil=300):
    from faster_whisper.vad import get_speech_timestamps, VadOptions
    sp = get_speech_timestamps(a, VadOptions(threshold=thr, min_silence_duration_ms=sil, speech_pad_ms=pad, max_speech_duration_s=longest))
    out = []
    for s in sp:
        if out and s["end"] - out[-1][0] <= longest * SR and s["start"] - out[-1][1] < gap * SR: out[-1][1] = s["end"]
        else: out.append([s["start"], s["end"]])
    return out

def quiet_chunks(a, longest, search):
    out, i, W = [], 0, 1600
    while i < len(a):
        if i + longest * SR >= len(a): out.append([i, len(a)]); break
        lo, hi = i + int((longest - search) * SR), i + int(longest * SR)
        cut = lo + W * int(np.argmin([np.square(a[k:k+W]).mean() for k in range(lo, hi - W, W)])) + W // 2
        out.append([i, cut]); i = cut
    return out

class Cohere:
    def __init__(self, kind):
        import onnxruntime as ort; from tokenizers import Tokenizer
        o = ort.SessionOptions(); o.intra_op_num_threads = 4; PREC and o.add_session_config_entry("session.x64quantprecision", "1"); self.kind = kind
        S = lambda f: ort.InferenceSession(f"{D}/{f}", o, providers=["CPUExecutionProvider"])
        self.tok = Tokenizer.from_file(f"{D}/tokenizer.json"); self.al = Tokenizer.from_file(f"{D}/align.json")
        self.blank = self.al.token_to_id("▁")
        self.prompt = [self.tok.token_to_id(t) for t in ["▁", "<|startofcontext|>", "<|startoftranscript|>", "<|pnc|>", "<|verbatim|>", "<|ja|>"]]
        if kind == "nano": self.enc, self.dec = S("encoder_int8h.onnx"), S("decoder_int8.onnx")
        elif kind == "2bq4": self.enc, self.dec = S("encoder_q4.onnx"), S("decoder_q4.onnx")
        else: self.one = S("cohere-transcribe-2-2b.int8.onnx")
    def run(self, a):
        if self.kind == "2b":
            ids, ctc, _ = self.one.run(["token_ids", "word_timestamp_logits", "word_boundary_logits"], {"audio": a[None], "prompt": np.array([self.prompt])})
            ids = [int(i) for i in np.ravel(ids)]; ctc = ctc[0]; ctc = ctc - np.logaddexp.reduce(ctc, axis=1, keepdims=True)
            return ids[len(self.prompt):] if ids[:6] == self.prompt else ids, ctc
        names = [o.name for o in self.enc.get_outputs()]
        eo = dict(zip(names, self.enc.run(None, {"input_features": features(a)[None]})))
        ctc = eo.pop("timestamp_logprobs")[0]
        past = {i.name: np.zeros([1, i.shape[1], 0, i.shape[3]], "float32") for i in self.dec.get_inputs() if i.name.startswith("past")}
        if not getattr(self, "told", 0): self.told = 1; print("IO", [(i.name, i.shape, i.type) for i in self.enc.get_inputs() + self.enc.get_outputs() + self.dec.get_inputs() + self.dec.get_outputs()])
        ids, feed, on = [], self.prompt, [o.name for o in self.dec.get_outputs()]
        while len(ids) < 440:
            r = dict(zip(on, self.dec.run(None, {"input_ids": np.array([feed]), **past, **eo})))
            past = {k.replace("present", "past"): v for k, v in r.items() if k != "logits"}
            t = int(r["logits"][0, -1].argmax())
            if t == 3: break
            ids.append(t); feed = [t]
        return ids, ctc
    def pieces(self, a):
        ids, ctc = self.run(a); ids = [i for i in ids if i != 3]
        words, buf = [], []
        for i in ids:
            buf.append(i); s = self.tok.decode(buf, skip_special_tokens=True)
            if "\ufffd" not in s: words.append(s); buf = []
        lab = [[l for l in self.al.encode(unicodedata.normalize("NFKC", w).casefold(), add_special_tokens=False).ids if l != self.blank] for w in words]
        flat = [l for x in lab for l in x]; T = len(ctc); 
        if not flat or len(flat) > T: return [(w, 0, len(a) / SR) for w in words]
        n = 2 * len(flat) + 1; st = np.full(n, self.blank); st[1::2] = flat
        E = ctc[:, st]; dp = np.full(n, -1e9); dp[:2] = E[0, :2]; bp = np.zeros((T, n), np.int8)
        skip = np.zeros(n, bool); skip[3::2] = st[3::2] != st[1:-2:2]
        for t in range(1, T):
            c0 = dp; c1 = np.concatenate([[-1e9], dp[:-1]]); c2 = np.where(skip, np.concatenate([[-1e9] * 2, dp[:-2]]), -1e9)
            c = np.stack([c0, c1, c2]); bp[t] = c.argmax(0); dp = c.max(0) + E[t]
        s = n - 1 if dp[-1] > dp[-2] else n - 2; path = [s]
        for t in range(T - 1, 0, -1): s -= int(bp[t, s]); path.append(s)
        path = path[::-1]; span = {}
        for t, s in enumerate(path):
            if s % 2: q = span.setdefault(s // 2, [t, t]); q[1] = t
        out, k, last = [], 0, 0.
        for w, l in zip(words, lab):
            if l and k in span and k + len(l) - 1 in span: s, e = span[k][0] * .08, (span[k + len(l) - 1][1] + 1) * .08
            else: s = e = last
            k += len(l); last = e; out.append((w, s, e))
        return out


import soundfile as sf, glob
def load_folder(root):
    texts = {}
    for f in glob.glob(f"{root}/**/*.jsonl", recursive=True):
        for k, l in enumerate(open(f, encoding="utf-8")):
            r = json.loads(l)
            if k == 0: print("ROW", json.dumps(r, ensure_ascii=False)[:600])
            t = next((r[c] for c in ("text", "transcription", "transcript", "sentence") if isinstance(r.get(c), str)), None)
            n = next((v for v in r.values() if isinstance(v, str) and v.endswith(".wav")), None)
            if t and n: texts[os.path.basename(n)] = t
    out = []
    for f in sorted(glob.glob(f"{root}/**/*.wav", recursive=True)):
        t = texts.get(os.path.basename(f))
        if not t: continue
        a, sr = sf.read(f, dtype="float32"); a = a.mean(1) if a.ndim > 1 else a
        m = int(len(a) * SR / sr); k = max(1, sr // SR); a = np.convolve(a, np.ones(k) / k, "same")
        out.append((np.interp(np.arange(m) * sr / SR, np.arange(len(a)), a).astype("float32"), t))
    return out
KIND = sys.argv[3]
if KIND == "talk":
    clips = load_folder(f"{D}/talk"); print("TALK", len(clips), sum(len(a) for a, _ in clips) / SR)
    load_clips = lambda p, n, seed: clips
SETS = {"tv": (f"{D}/a.parquet", 100), "read": (f"{D}/a.parquet", 60), "pod": (f"{D}/a.parquet", 60), "talk": ("", 0)}
name, a, refs, gaps = build(KIND, *SETS[KIND]); secs = len(a) / SR
sf.write("/tmp/x.wav", a, SR)
print("REFERENCE"); [print(f"  {s:7.2f} {e:7.2f} {t.strip()}") for s, e, t in refs[:40]]
t0 = time.time()
if what == "turbo":
    out, segs, wall = whisper("now", "/tmp/x.wav", ["-m", f"{D}/model.bin", "-bs", "1", "-bo", "1"]); shown = segs
elif what.startswith("app"):
    r = subprocess.run([*os.environ["HEAR"].split(), "/tmp/x.wav"], check=True, capture_output=True, text=True); wall = float(re.search(r"in ([0-9.]+) s", r.stderr)[1])
    shown = [(t, int(x) / 1000, int(y) / 1000) for x, y, t in (l.split("\t") for l in r.stdout.splitlines())]
    out = [(c, s + (e - s) * i / len(t), s + (e - s) * (i + 1) / len(t)) for t, s, e in shown for i, c in enumerate(t)]
else:
    if what == "parakeet":
        import sherpa_onnx
        m = glob.glob(f"{D}/pk/**/model*.onnx", recursive=True)[0]; print("SIZE", os.path.getsize(m))
        rec = sherpa_onnx.OfflineRecognizer.from_nemo_ctc(m, glob.glob(f"{D}/pk/**/tokens.txt", recursive=True)[0], num_threads=4)
        def pieces(x):
            st = rec.create_stream(); st.accept_waveform(SR, x); rec.decode_stream(st); r = st.result
            return [(t.replace("▁", ""), s, s + .08) for t, s in zip(r.tokens, r.timestamps)]
    else: pieces = Cohere(what.split("-")[1]).pieces
    t0 = time.time(); out, shown = [], []
    for s, e in chunks(a, longest=15, gap=.7, pad=400):
        p = [(w, x + s / SR, y + s / SR) for w, x, y in pieces(a[s:e])]; out += p; shown.append(("".join(w for w, _, _ in p), s / SR, e / SR))
    wall = time.time() - t0
score(f"{what} {name} u8={PREC}", out, refs, gaps, secs, wall)
[print(f"  {s:7.2f} {e:7.2f} {t.strip()}") for t, s, e in shown[:80]]
import resource; print("peak MB", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss // 1024)
