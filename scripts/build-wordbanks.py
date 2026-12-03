import csv
import json
import os
import re
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / ".tmp-words-full" / "English-word-dataset-and-reptile-main"
ECDICT = ROOT / ".tmp-ecdict" / "package" / "data" / "ecdict.sqlite"
OUTPUT = ROOT / "public" / "data"

BANKS = {
    "gaokao": {
        "title": "高考英语 3500",
        "short": "高考",
        "files": ["其他词汇/初高中词汇/GaoZhongluan_2.json"],
    },
    "cet4": {
        "title": "大学英语四级",
        "short": "四级",
        "files": [
            "四级词汇/CET4_3.json",
            "四级词汇/CET4luan_1.json",
            "四级词汇/CET4luan_2.json",
        ],
    },
    "cet6": {
        "title": "大学英语六级",
        "short": "六级",
        "files": ["六级词汇/CET6_2.json", "六级词汇/CET6luan_1.json"],
    },
    "tem8": {
        "title": "英语专业八级",
        "short": "专八",
        "files": ["专四专八词汇/Level8_1.json", "专四专八词汇/Level8luan_2.json.wydl"],
    },
}


def clean_text(value):
    if not value:
        return ""
    text = re.sub(r"<[^>]+>", "", str(value))
    text = text.replace("\\r", " ").replace("\\n", " ")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def normalize_word(value):
    value = clean_text(value).lower()
    value = re.sub(r"^[^a-z]+|[^a-z'-]+$", "", value)
    return value


def read_bank(files):
    rows = {}
    for relative in files:
        path = SOURCE / relative
        with path.open("r", encoding="utf-8") as handle:
            for line in handle:
                try:
                    row = json.loads(line)
                except json.JSONDecodeError:
                    continue
                word = normalize_word(row.get("headWord"))
                if not word:
                    continue
                entry = rows.setdefault(word, {"word": word, "rank": len(rows) + 1})
                node = row.get("content", {}).get("word", {})
                content = node.get("content", node)
                translations = content.get("trans") or []
                if translations and entry.get("meaning") is None:
                    parts = []
                    for item in translations[:3]:
                        pos = clean_text(item.get("pos"))
                        cn = clean_text(item.get("tranCn"))
                        if cn:
                            parts.append(f"{pos + ' ' if pos else ''}{cn}")
                    entry["meaning"] = "；".join(parts)
                    entry["phonetic"] = clean_text(content.get("usphone") or content.get("ukphone") or content.get("phone"))
                    sentences = content.get("sentence", {}).get("sentences") or []
                    if sentences:
                        example = clean_text(sentences[0].get("sContent"))
                        example_cn = clean_text(sentences[0].get("sCn"))
                        if example:
                            entry["example"] = example
                        if example_cn:
                            entry["exampleCn"] = example_cn
    return rows


def read_ecdict_tags():
    tags = {}
    connection = sqlite3.connect(ECDICT)
    query = "select normalized, tags from entries where tags <> ''"
    for normalized, raw_tags in connection.execute(query):
        word = normalize_word(normalized)
        if word:
            tags[word] = set(raw_tags.split())
    connection.close()
    return tags


def fallback_for(word, tags):
    raw_tags = tags.get(word, set())
    if "cet4" in raw_tags:
        return "cet4"
    if "cet6" in raw_tags:
        return "cet6"
    if "gk" in raw_tags:
        return "gaokao"
    if "gre" in raw_tags:
        return "tem8"
    return ""


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    tags = read_ecdict_tags()
    seen = {}
    manifest = {"generatedAt": "2026-12-03", "source": "ECDICT + Gaokao/CET/TEM8 word datasets", "banks": {}}

    for key, config in BANKS.items():
        rows = read_bank(config["files"])
        ordered = list(rows.values())
        for index, entry in enumerate(ordered, 1):
            entry["rank"] = index
            entry["meaning"] = entry.get("meaning") or ""
            entry["phonetic"] = entry.get("phonetic") or ""
            if key == "tem8":
                inferred = fallback_for(entry["word"], tags)
                if inferred:
                    entry["level"] = inferred
            if not entry.get("example"):
                entry.pop("example", None)
                entry.pop("exampleCn", None)
            seen[entry["word"]] = True
        file_name = f"words-{key}.json"
        with (OUTPUT / file_name).open("w", encoding="utf-8") as handle:
            json.dump(ordered, handle, ensure_ascii=False, separators=(",", ":"))
        manifest["banks"][key] = {
            "title": config["title"],
            "short": config["short"],
            "file": file_name,
            "count": len(ordered),
        }
        print(f"{key}: {len(ordered)}")

    manifest["all"] = {
        "title": "综合挑战",
        "short": "综合",
        "count": len(seen),
    }
    with (OUTPUT / "manifest.json").open("w", encoding="utf-8") as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)
    print(f"all unique: {len(seen)}")


if __name__ == "__main__":
    build()
