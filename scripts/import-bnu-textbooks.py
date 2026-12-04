"""Build Beijing Normal University textbook shelves from verified unit lists.

The public publisher vocabulary pages provide the real unit directory and the
words printed in each unit. The XLSX files fill in meanings and preserve any
source entries whose unit cannot be verified in the separate supplemental list.
"""

from __future__ import annotations

import argparse
import json
import re
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE = ROOT / ".tmp-bnu" / "source"
DEFAULT_OUTPUT = ROOT / "public" / "data" / "textbooks"
DEFAULT_UNITS = ROOT / "scripts" / "data" / "bnu-unit-wordlists.json"
RAW_SOURCE_BASE = (
    "https://raw.githubusercontent.com/C3H3-AI/vocab-wordbank/main/"
    "sources/lilinji/"
)

BOOKS = (
    {
        "id": "bnu-junior-g7-s1",
        "filename": "北师大版初中英语七年级上册.xlsx",
        "shortTitle": "七年级上册",
        "title": "北师大版初中英语 · 七年级上册",
        "stage": "junior",
        "edition": "北师大版初中英语（2024 秋）",
        "cover": "covers/bnu-7s_2024.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/7s_2024/",
    },
    {
        "id": "bnu-junior-g7-s2",
        "filename": "北师大版初中英语七年级下册.xlsx",
        "shortTitle": "七年级下册",
        "title": "北师大版初中英语 · 七年级下册",
        "stage": "junior",
        "edition": "北师大版初中英语（2025 春）",
        "cover": "covers/bnu-7x_2025.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/7x_2025/",
    },
    {
        "id": "bnu-junior-g8-s1",
        "filename": "北师大版初中英语八年级上册.xlsx",
        "shortTitle": "八年级上册",
        "title": "北师大版初中英语 · 八年级上册",
        "stage": "junior",
        "edition": "北师大版初中英语（2025 秋）",
        "cover": "covers/bnu-8s_2025.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/8s_2025/",
    },
    {
        "id": "bnu-junior-g8-s2",
        "filename": "北师大版初中英语八年级下册.xlsx",
        "shortTitle": "八年级下册",
        "title": "北师大版初中英语 · 八年级下册",
        "stage": "junior",
        "edition": "北师大版初中英语（2026 春）",
        "cover": "covers/bnu-8x_2026.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/8x_2026/",
    },
    {
        "id": "bnu-junior-g9",
        "filename": "北师大版初中英语九年级全一册.xlsx",
        "shortTitle": "九年级全一册",
        "title": "北师大版初中英语 · 九年级全一册",
        "stage": "junior",
        "edition": "北师大版初中英语（2026 秋）",
        "cover": "covers/bnu-9s_2026.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/9s_2026/",
    },
    {
        "id": "bnu-senior-compulsory-1",
        "filename": "北师大版高中英语必修一.xlsx",
        "shortTitle": "必修第一册",
        "title": "北师大版高中英语 · 必修第一册",
        "stage": "senior",
        "edition": "北师大版高中英语 2019",
        "cover": "covers/bnu-gzbxd1c.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/gzbxd1c/",
    },
    {
        "id": "bnu-senior-compulsory-2",
        "filename": "北师大版高中英语必修二.xlsx",
        "shortTitle": "必修第二册",
        "title": "北师大版高中英语 · 必修第二册",
        "stage": "senior",
        "edition": "北师大版高中英语 2019",
        "cover": "covers/bnu-gzbxd2c.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/gzbxd2c/",
    },
    {
        "id": "bnu-senior-compulsory-3",
        "filename": "北师大版高中英语必修三.xlsx",
        "shortTitle": "必修第三册",
        "title": "北师大版高中英语 · 必修第三册",
        "stage": "senior",
        "edition": "北师大版高中英语 2019",
        "cover": "covers/bnu-gzbxd3c.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/gzbxd3c/",
    },
    {
        "id": "bnu-senior-optional-1",
        "filename": "北师大版高中英语选择性必修一.xlsx",
        "shortTitle": "选择性必修一",
        "title": "北师大版高中英语 · 选择性必修第一册",
        "stage": "senior",
        "edition": "北师大版高中英语 2019",
        "cover": "covers/bnu-gzxzxbxd1c.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/gzxzxbxd1c/",
    },
    {
        "id": "bnu-senior-optional-2",
        "filename": "北师大版高中英语选择性必修二.xlsx",
        "shortTitle": "选择性必修二",
        "title": "北师大版高中英语 · 选择性必修第二册",
        "stage": "senior",
        "edition": "北师大版高中英语 2019",
        "cover": "covers/bnu-gzxzxbxd2c.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/gzxzxbxd2c/",
    },
    {
        "id": "bnu-senior-optional-3",
        "filename": "北师大版高中英语选择性必修三.xlsx",
        "shortTitle": "选择性必修三",
        "title": "北师大版高中英语 · 选择性必修第三册",
        "stage": "senior",
        "edition": "北师大版高中英语 2019",
        "cover": "covers/bnu-gzxzxbxd3c.jpg",
        "sourcePage": "http://www.dzkbw.com/books/bsd/yingyu/gzxzxbxd3c/",
    },
)
EXPECTED_UNITS = {
    "bnu-junior-g7-s1": 4,
    "bnu-junior-g7-s2": 6,
    "bnu-junior-g8-s1": 6,
    "bnu-junior-g8-s2": 6,
    "bnu-junior-g9": 5,
    "bnu-senior-compulsory-1": 3,
    "bnu-senior-compulsory-2": 3,
    "bnu-senior-compulsory-3": 3,
    "bnu-senior-optional-1": 3,
    "bnu-senior-optional-2": 3,
    "bnu-senior-optional-3": 3,
}


def clean_text(value: object) -> str:
    if value is None:
        return ""
    text = unicodedata.normalize("NFKC", str(value))
    text = text.replace("\u00a0", " ")
    return re.sub(r"\s+", " ", text).strip()


def clean_word(value: object) -> str:
    text = str(value or "").replace("\u00a0", " ")
    text = unicodedata.normalize("NFKC", text)
    return re.sub(r"\s+", " ", text).strip(" ,;")


def clean_meaning(value: object) -> str:
    if value is None:
        return ""
    text = str(value).replace("\u00a0", " ")
    lines = [
        re.sub(r"\s+", " ", line).strip()
        for line in text.splitlines()
        if line.strip()
    ]
    return "\n".join(line for line in lines if line not in {"无", "none"})


def word_identity(value: object) -> str:
    text = unicodedata.normalize("NFKC", clean_word(value)).casefold()
    return re.sub(r"[^a-z0-9]", "", text)


def read_book(
    config: dict[str, str],
    source: Path,
    verified_units: list[dict],
) -> dict:
    workbook = load_workbook(source / config["filename"], read_only=True, data_only=True)
    worksheet = workbook.worksheets[0]
    words = []
    seen: set[str] = set()

    for row in worksheet.iter_rows(min_row=2, values_only=True):
        english = clean_word(row[0] if len(row) > 0 else "")
        meaning = clean_meaning(row[3] if len(row) > 3 else "")
        identity = english.casefold()
        if not english or not meaning or identity in seen:
            continue
        seen.add(identity)
        entry = {"en": english, "zh": meaning}
        phonetic = clean_text(row[1] if len(row) > 1 else "")
        if phonetic:
            entry["phonetic"] = phonetic
        words.append(entry)

    units = []
    assigned: set[str] = set()
    for unit_index, unit in enumerate(verified_units, start=1):
        unit_words = []
        unit_seen: set[str] = set()
        for word in unit.get("words", []):
            english = clean_word(word.get("en"))
            meaning = clean_meaning(word.get("zh"))
            identity = word_identity(english)
            if not identity or not meaning or identity in unit_seen:
                continue
            entry = {"en": english, "zh": meaning}
            phonetic = clean_text(word.get("phonetic"))
            if phonetic:
                entry["phonetic"] = phonetic
            unit_seen.add(identity)
            assigned.add(identity)
            unit_words.append(entry)
        units.append(
            {
                "id": unit.get("id") or f"unit-{unit_index}",
                "title": clean_text(unit.get("title") or f"Unit {unit_index}"),
                "words": unit_words,
            }
        )

    supplemental_words = [
        word for word in words if word_identity(word["en"]) not in assigned
    ]
    book = {
        "id": config["id"],
        "title": config["title"],
        "stage": config["stage"],
        "edition": config["edition"],
        "source": "北京师范大学出版社公开教材目录及 Vocabulary in Each Unit",
        "note": (
            "单元目录和词条依据出版社公开词汇页；"
            "无法确认单元归属的源词条保留在整册补充词汇。"
        ),
        "units": units,
    }
    if supplemental_words:
        book["supplementalWords"] = supplemental_words
    return book


def validate_book(book: dict, expected_units: int) -> None:
    units = book["units"]
    if len(units) != expected_units:
        raise RuntimeError(
            f"{book['id']} must have {expected_units} real units, "
            f"found {len(units)}"
        )
    for unit_index, unit in enumerate(units, start=1):
        if not unit["title"].startswith(f"Unit {unit_index} "):
            raise RuntimeError(
                f"{book['id']} unit {unit_index} has an unexpected title"
            )
        if not unit["words"]:
            raise RuntimeError(f"Empty unit found in {book['id']} unit {unit_index}")
        identities = []
        for word in unit["words"]:
            identity = word_identity(word["en"])
            meaning = clean_meaning(word["zh"])
            if not identity or not re.search(r"[a-z]", word["en"], re.IGNORECASE):
                raise RuntimeError(
                    f"Invalid word in {book['id']} unit {unit_index}: {word['en']!r}"
                )
            if not meaning or "待核验" in meaning:
                raise RuntimeError(
                    f"Unverified meaning in {book['id']} unit {unit_index}: "
                    f"{word['en']}"
                )
            identities.append(identity)
        if len(identities) != len(set(identities)):
            raise RuntimeError(
                f"Duplicate word in {book['id']} unit {unit_index}"
            )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=DEFAULT_SOURCE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--units", type=Path, default=DEFAULT_UNITS)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    args.source.mkdir(parents=True, exist_ok=True)
    verified_units = json.loads(args.units.read_text(encoding="utf-8"))

    index_path = args.output / "index.json"
    index = (
        json.loads(index_path.read_text(encoding="utf-8"))
        if index_path.exists()
        else {"notice": "", "books": []}
    )
    existing = [
        book
        for book in index["books"]
        if not str(book.get("id", "")).startswith("bnu-")
    ]
    index["notice"] = (
        "内置人教版与北师大版初中、高中教材。北师大版按出版社真实单元展示，"
        "无法确认归属的词条单独保留在整册补充词汇。"
    )
    generated = []

    for config in BOOKS:
        source_path = args.source / config["filename"]
        if not source_path.exists():
            print(f"downloading {config['filename']}")
            with urllib.request.urlopen(
                RAW_SOURCE_BASE + urllib.parse.quote(config["filename"]),
                timeout=45,
            ) as response:
                source_path.write_bytes(response.read())
        book = read_book(
            config,
            args.source,
            verified_units.get(config["id"], []),
        )
        expected_units = EXPECTED_UNITS[config["id"]]
        validate_book(book, expected_units)
        output_path = args.output / f"{config['id']}.json"
        output_path.write_text(
            json.dumps(book, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        word_count = sum(len(unit["words"]) for unit in book["units"]) + len(
            book.get("supplementalWords", [])
        )
        generated.append(
            {
                "id": config["id"],
                "title": config["title"],
                "shortTitle": config["shortTitle"],
                "stage": config["stage"],
                "edition": config["edition"],
                "file": output_path.name,
                "cover": config["cover"],
                "words": word_count,
                "units": len(book["units"]),
                "sourcePage": config["sourcePage"],
            }
        )
        print(f"{config['id']}: {word_count} words")

    index["books"] = existing + generated
    index_path.write_text(
        json.dumps(index, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
