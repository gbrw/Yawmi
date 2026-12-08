"""Extract the supplied recurring Ramadi timetable without modifying the workbook."""
import argparse
import calendar
import hashlib
import json
from datetime import time
from pathlib import Path

from openpyxl import load_workbook

SOURCE_SHA = "dbb561317042916866c74715c42ec293e909d5e28e72edce6abdfeffc2f62ffd"
SHEET = "ورقة1"
HEADERS = ("التاريخ", "الفجر", "الشروق", "الظهر", "العصر", "المغرب", "العشاء")
EVENTS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]


def require(condition, message):
    if not condition:
        raise ValueError(message)


def extract(path):
    checksum = hashlib.sha256(path.read_bytes()).hexdigest()
    require(checksum == SOURCE_SHA, "Unexpected source workbook checksum")
    workbook = load_workbook(path, read_only=True, data_only=False)
    try:
        require(workbook.sheetnames == [SHEET], "Unexpected worksheet layout")
        rows = list(workbook[SHEET].values)
    finally:
        workbook.close()
    while rows and all(value is None for value in rows[-1]):
        rows.pop()
    require(len(rows) == 373 and rows[0] == HEADERS, "Unexpected table dimensions or headers")
    days, excluded, jumps = {}, [], []
    previous = None
    for month in range(1, 13):
        last_day = calendar.monthrange(2021, month)[1]
        offset = 1 + (month - 1) * 31
        for day in range(1, 32):
            row = rows[offset + day - 1]
            key = f"{month:02}-{day:02}"
            require(row[0] == day, f"{key}: unexpected day number")
            values = row[1:]
            require(
                len(values) == 6 and all(isinstance(t, time) and not (t.second or t.microsecond) for t in values),
                f"{key}: expected six Excel minute values",
            )
            if day > last_day:
                require(values == rows[offset + last_day - 1][1:], f"{key}: unexpected padding values")
                excluded.append(key)
                continue
            require(all(t.hour < 12 for t in (*values[:2], *values[3:])), f"{key}: unexpected hour encoding")
            minutes = [t.hour * 60 + t.minute + (720 if i >= 3 else 0) for i, t in enumerate(values)]
            require(all(a < b for a, b in zip(minutes, minutes[1:])), f"{key}: event order")
            if previous:
                for event, before, after in zip(EVENTS, previous, minutes):
                    if abs(after - before) > 3:
                        jumps.append({"day": key, "event": event, "delta": after - before})
            previous = minutes
            days[key] = minutes
    require(len(days) == 365 and len(excluded) == 7, "Unexpected calendar coverage")
    return {
        "source": {
            "title": "الرمادي 2021",
            "year": 2021,
            "sheet": SHEET,
            "sha256": checksum,
            "timezone": "Asia/Baghdad",
            "events": EVENTS,
            "units": "minutes after local midnight",
            "excludedPaddingDays": excluded,
            "adjacentChangesOverThreeMinutes": jumps,
        },
        "days": days,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--output", type=Path, default=Path("src/data/ramadi.json"))
    args = parser.parse_args()
    data = extract(args.workbook)
    args.output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Validated {len(data['days'])} days and {len(data['days']) * 6} events")
    print(data["source"])
