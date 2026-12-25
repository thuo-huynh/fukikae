"""Manual probe of translation models under llama-server (used by .github/workflows/llm-probe.yml).

usage: llm_probe.py <model name>; the server listens on localhost:8099.
Prints one block per prompt strategy, for a person to compare."""
import json, re, sys, time, urllib.request

# Lines as YouTube cuts them: one sentence often spans several Lines.
LINES = [
    "Bite size Japaneseのレイラです。",
    "元気ですか？",
    "今日のエピソードでは、",
    "「自然な日本語って何？」ということについて",
    "みなさんと一緒に、考えてみたいなと思っています。",
    "私も今、英語の勉強、頑張ってるんだけど",
    "なかなかうまくならなくて、",
    "ちょっと落ち込むこともあるんですよね。",
    "「不自然な日本語は恥ずかしい」って",
    "みなさんも、絶対思ってますよね？",
    "「早く自然な日本語を話せるようになりたい！」",
    "でもね、",
    "間違えても全然大丈夫です。",
    "この間、友達とカフェに行ったんですけど、",
    "隣の人がすごく大きい声で電話してて、",
    "うるさいなあって思っちゃいました。",
    "そしたら友達が「まあまあ、落ち着いて」って。",
    "お疲れ様でした。",
    "それでは、また次のエピソードでお会いしましょう。",
    "今日は京都の古いお寺に行きました。",
    "庭がとても静かできれいでした。",
    "ていうか、昨日のドラマ見た？",
    "見た見た！めっちゃ泣いた。",
    "え、マジで？私まだ見てないからネタバレしないでね。",
    "部長、こちらの資料をご確認いただけますでしょうか。",
    "すみません、ちょっとお時間よろしいですか？",
    "やっぱり日本の夏は蒸し暑くて、",
    "外に出るだけで汗だくになっちゃうんですよ。",
    "頑張ってください！応援しています。",
]
END = re.compile(r"[。！？!?」]$")
TITLE = "自然な日本語ってなに？ Japanese Listening Practice"
name = sys.argv[1]

def groups():
    out, cur = [], []
    for l in LINES:
        cur.append(l)
        if END.search(l) or len(cur) == 4:
            out.append(cur); cur = []
    return out + ([cur] if cur else [])

def ask(prompt, n=300, penalty=1.0):
    body = {"messages": [{"role": "user", "content": prompt}], "temperature": 0, "repeat_penalty": penalty, "max_tokens": n, "cache_prompt": True}
    req = urllib.request.Request("http://localhost:8099/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=600))["choices"][0]["message"]["content"].strip()

CASUAL = "natural everyday spoken Vietnamese, like subtitles of a friendly video"
MINH = "văn nói tiếng Việt tự nhiên, thân thiện như phụ đề video; người nói xưng \"mình\", gọi người xem là \"các bạn\""
KEEP = "You must **retain the exact same number of delimiters in the translation. Strictly do not omit, escape, or translate these symbols, and pay close attention to their placement**."

def run(title, sep, style, pairs, with_title, penalty=1.0):
    t = time.time(); print(f"\n== {name} | {title}", flush=True)
    hist, bad = [], 0
    for g in groups():
        bg = ([f"Video: {TITLE}"] if with_title else []) + [f"{a} => {b}" for a, b in hist[-pairs:] if pairs]
        p = ("*[Background Information]*\n" + "\n".join(bg) + "\n\n") if bg else ""
        p += "Please translate the following text into Vietnamese" + (", taking the provided background information into consideration" if bg else "") + "."
        if style: p += f" Note that the translation style must strictly conform to [**{style}**]."
        if len(g) > 1: p += "\n" + KEEP
        p += " Only output the translated result without any additional explanation.\n\n" + ("*[Source Text]*\n" if bg else "") + sep.join(g)
        out = ask(p, penalty=penalty)
        got = [x.strip() for x in out.split(sep.strip() or sep) if x.strip()]
        ok = len(got) == len(g); bad += not ok
        hist.append(("".join(g), " ".join(got)))
        print("  " if ok else "X ", " / ".join(g), "->", " / ".join(got), flush=True)
    print(f"-- {time.time() - t:.1f} s for {len(LINES)} lines, {bad} groups misaligned", flush=True)

ask("Translate the following text into Vietnamese:\n\nこんにちは")
run("bar, casual, no background", " ‖ ", CASUAL, 0, False)
run("bar, casual, title + 2 pairs", " ‖ ", CASUAL, 2, True)
run("newline, casual, title + 2 pairs", "\n", CASUAL, 2, True)
run("bar, mình, title + 2 pairs", " ‖ ", MINH, 2, True)
run("bar, mình, no background", " ‖ ", MINH, 0, False)
run("pipe, mình, 1 pair", " | ", MINH, 1, False)
