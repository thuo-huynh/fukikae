"""Puts a lesson and a saved word into a library, or checks that both are still there."""
import sqlite3
import sys

action, path = sys.argv[1:]
db = sqlite3.connect(path)
WHEN = "2026-01-01T00:00:00Z"
if action == "seed":
    source = db.execute(
        "INSERT INTO source(kind, title, origin_uri, created_at) VALUES ('text', 'upgrade test', 'text:', ?)", (WHEN,)
    ).lastrowid
    track = db.execute("INSERT INTO track(source_id, lang, origin) VALUES (?, 'ja', 'text')", (source,)).lastrowid
    db.execute("INSERT INTO line(track_id, idx, text) VALUES (?, 0, '庭がきれいです。')", (track,))
    db.execute("INSERT INTO saved_word(lemma, reading, meaning_vi, created_at) VALUES ('庭', 'にわ', 'vườn', ?)", (WHEN,))
    db.commit()
found = [
    db.execute("SELECT count(*) FROM source JOIN track ON source_id = source.id JOIN line ON track_id = track.id WHERE title = 'upgrade test'").fetchone()[0],
    db.execute("SELECT count(*) FROM saved_word WHERE meaning_vi = 'vườn'").fetchone()[0],
]
print(action, found, db.execute("PRAGMA integrity_check").fetchone()[0])
sys.exit(found != [1, 1])
