"""Manual probe for TranslateGemma under llama-server (used by .github/workflows/llm-probe.yml)."""
import json, time, urllib.request

LINES = [
    "皆さん、こんにちは。",
    "「不自然な日本語は恥ずかしい」って",
    "みなさんも、絶対思ってますよね？",
    "「早く自然な日本語を話せるようになりたい！」",
    "今日は京都の古いお寺に行きました。",
    "庭がとても静かできれいでした。",
]

def post(path, body):
    req = urllib.request.Request("http://localhost:8099" + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    t = time.time()
    out = json.load(urllib.request.urlopen(req, timeout=600))
    return out, time.time() - t

# 1. The official structured message through the model's own template.
for line in LINES[:3]:
    out, dt = post("/v1/chat/completions", {"messages": [{"role": "user", "content": [{"type": "text", "source_lang_code": "ja", "target_lang_code": "vi", "text": line}]}], "temperature": 0, "max_tokens": 200})
    print("structured", round(dt, 1), "s |", line, "->", out["choices"][0]["message"]["content"])

# 2. Plain prompt with context of earlier lines.
for i, line in enumerate(LINES):
    ctx = "\n".join(LINES[max(0, i - 3):i])
    prompt = (
        "You are a professional Japanese (ja) to Vietnamese (vi) translator. Your goal is to accurately convey the meaning and nuances "
        "of the original Japanese text while adhering to Vietnamese grammar, vocabulary, and cultural sensitivities. "
        "These are subtitle lines of a spoken video. Earlier lines, for context only:\n" + (ctx or "(none)") + "\n"
        "Produce only the Vietnamese translation of the line below, natural as Vietnamese speech, without any additional explanations or commentary. "
        "Please translate the following Japanese text into Vietnamese:\n\n\n" + line
    )
    out, dt = post("/v1/chat/completions", {"messages": [{"role": "user", "content": prompt}], "temperature": 0, "max_tokens": 200})
    print("context", round(dt, 1), "s |", line, "->", out["choices"][0]["message"]["content"], "| usage", out.get("usage"))
