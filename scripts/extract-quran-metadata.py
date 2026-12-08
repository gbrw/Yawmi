"""Validate the verbatim Tanzil download and emit its separate navigation index."""
import argparse
import hashlib
import json
import xml.etree.ElementTree as ET
from pathlib import Path

TEXT_SHA = "bf4f57b968d03f4131c070b1e285da9be0e0a108a21c910e872801ca273312c8"
INDEX_SHA = "8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a"

def require(condition, message):
    if not condition:
        raise ValueError(message)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("metadata", type=Path)
    parser.add_argument("--text", type=Path, default=Path("public/sources/quran-uthmani.txt"))
    parser.add_argument("--output", type=Path, default=Path("src/data/quran-index.json"))
    args = parser.parse_args()
    text = args.text.read_bytes()
    xml = args.metadata.read_bytes()
    require(hashlib.sha256(text).hexdigest() == TEXT_SHA, "Unexpected Uthmani source checksum")
    require(hashlib.sha256(xml).hexdigest() == INDEX_SHA, "Unexpected metadata checksum")
    metadata = ET.fromstring(xml)
    lines = text.decode("utf-8").split("\n")
    rows = [line.split("|", 2) for line in lines if line and not line.startswith("#")]
    surahs, pages = [], []
    cursor = 0
    for node in metadata.findall("./suras/sura"):
        n, count, start = (int(node.get(key)) for key in ("index", "ayas", "start"))
        require(n == len(surahs) + 1 and start == cursor and count > 0, "Unexpected surah index")
        surahs.append({"name": node.get("name"), "start": start, "end": start + count})
        for aya in range(1, count + 1):
            number, verse, body = rows[cursor]
            require(number == str(n) and verse == str(aya) and bool(body), "Unexpected verse identifier or empty text")
            cursor += 1
    require(cursor == len(rows) == 6236 and len(surahs) == 114, "Unexpected verse count")
    for node in metadata.findall("./pages/page"):
        index, n, aya = (int(node.get(key)) for key in ("index", "sura", "aya"))
        surah = surahs[n - 1]
        start = surah["start"] + aya - 1
        require(index == len(pages) + 1 and surah["start"] <= start < surah["end"], "Invalid page boundary")
        require(start > pages[-1] if pages else start == 0, "Unsorted page boundary")
        pages.append(start)
    require(len(pages) == 604 and surahs[17]["end"] - surahs[17]["start"] == 110, "Unexpected page count or Al-Kahf")
    args.output.write_text(json.dumps({
        "source": "Tanzil Project",
        "metadataCopyright": metadata.get("copyright"),
        "metadataLicense": "CC BY 3.0",
        "metadataSha256": INDEX_SHA,
        "textVersion": "Uthmani 1.1",
        "textSha256": TEXT_SHA,
        "surahs": surahs,
        "pages": pages,
        "verseCount": cursor,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Validated {cursor} verses, {len(surahs)} surahs and {len(pages)} pages")

if __name__ == "__main__":
    main()
