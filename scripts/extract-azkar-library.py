"""Extract reading text from the pinned MIT-licensed Azkar source."""
import hashlib
import json
import sys
from pathlib import Path

source = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(source).hexdigest() != "ea0d8daf5a3a0313ba676f187c0667daabe06b7e142124c27482f262c63fa698":
    raise ValueError("Unexpected upstream Azkar source")

groups = []
for (title, entries), group in zip(
    json.loads(source).items(),
    ("morning", "evening", "after-prayer", "tasbih", "bedtime", "waking", "quran", "prophets"),
    strict=True,
):
    texts = []
    for entry in entries:
        for row in entry if isinstance(entry, list) else [entry]:
            if row["content"] == row["count"] == "stop":
                continue
            content = row["content"]
            if not isinstance(content, str) or not content.strip():
                raise ValueError(f"Missing text in {title}")
            texts.append(content)
    groups.append({"id": group, "title": title, "texts": texts})

if sum(len(group["texts"]) for group in groups) != 127:
    raise ValueError("Unexpected number of Azkar entries")
output = Path(__file__).resolve().parents[1] / "src/data/azkar-library.json"
output.write_text(json.dumps(groups, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
