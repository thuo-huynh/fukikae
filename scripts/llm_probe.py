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
]
END = re.compile(r"[。！？!?」]$")
STYLE = "natural spoken Vietnamese, the way a friendly host talks to viewers"

def groups():
    out, cur = [], []
    for l in LINES:
        cur.append(l)
        if END.search(l) or len(cur) == 4:
            out.append(cur); cur = []
    return out + ([cur] if cur else [])

def ask(prompt, n=300):
    body = {"messages": [{"role": "user", "content": prompt}], "temperature": 0, "max_tokens": n, "cache_prompt": True}
    req = urllib.request.Request("http://localhost:8099/v1/chat/completions", json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=600))["choices"][0]["message"]["content"].strip()

def show(title, items, f):
    t = time.time(); print(f"\n== {name} | {title}", flush=True)
    for it in items:
        try: out = f(it)
        except Exception as e: out = f"ERROR {e}"
        print(json.dumps(it, ensure_ascii=False), "->", json.dumps(out, ensure_ascii=False), flush=True)
    print(f"-- {time.time() - t:.1f} s for {len(LINES)} lines", flush=True)

name = sys.argv[1]
plain = "Translate the following text into Vietnamese. Note that you should only output the translated result without any additional explanation:\n\n"
ask(plain + "こんにちは")  # warm up

show("alone", LINES, lambda l: ask(plain + l))

done = []
def background(l):
    ctx = "\n".join(LINES[max(0, len(done) - 4):len(done)])
    done.append(l)
    return ask((f"[Background information]\n{ctx}\n\n" if ctx else "") + "Please translate the following text into Vietnamese, taking the provided background information into consideration. "
               f"Style: {STYLE}. Only output the translated result without any additional explanation:\n\n" + l)
show("previous lines as background", LINES, background)

hist = []
def sentence(g):
    ctx = "\n".join(f"{a} => {b}" for a, b in hist[-3:])
    out = ask((f"[Background information: earlier subtitles, already translated]\n{ctx}\n\n" if ctx else "") +
              f"Translate the following text into Vietnamese. Style: {STYLE}. Only output the translated result without any additional explanation:\n\n" + "".join(g))
    hist.append(("".join(g), out)); return out
show("whole sentences, earlier pairs as background", groups(), sentence)

show("whole sentences, delimiters", groups(), lambda g: ask(
    f"Translate the following text into Vietnamese. Style: {STYLE}. You must retain the exact same number of delimiters ‖ in the translation, in matching places. "
    "Only output the translated result without any additional explanation:\n\n" + " ‖ ".join(g)))

def block(ls):
    return ask(f"These are consecutive subtitle lines of one Japanese video. Translate each into Vietnamese. Style: {STYLE}. Keep the numbers, one translated line for each numbered line, no explanation:\n\n"
               + "\n".join(f"{i+1}. {l}" for i, l in enumerate(ls)), 900)
show("numbered blocks of 7", [LINES[i:i + 7] for i in range(0, len(LINES), 7)], block)
