"""Build per-part-of-speech study data for the bundled word lists.

Oxford pages are queried only for multi-sense words and cached as one short
usage example per part of speech. The generated word files never contain a
full dictionary entry or a complete page copy.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "data"
CACHE_DIR = ROOT / ".tmp-senses" / "oxford"
OXFORD_BASE = "https://www.oxfordlearnersdictionaries.com/definition/english"

POS_ALIASES = {
    "n": "n",
    "noun": "n",
    "v": "v",
    "verb": "v",
    "vi": "v",
    "vt": "v",
    "adj": "adj",
    "adjective": "adj",
    "adv": "adv",
    "adverb": "adv",
    "prep": "prep",
    "preposition": "prep",
    "pron": "pron",
    "pronoun": "pron",
    "conj": "conj",
    "conjunction": "conj",
    "num": "num",
    "number": "num",
    "int": "int",
    "interj": "int",
    "interjection": "int",
    "abbr": "abbr",
    "abbreviation": "abbr",
    "aux": "aux",
    "auxiliary": "aux",
    "modal": "aux",
    "det": "det",
    "determiner": "det",
    "art": "art",
    "article": "art",
    "phr": "phr",
    "phrase": "phr",
}
POS_PATTERN = re.compile(
    r"(?:^|[；;\s])((?:n|v|vt|vi|adj|adv|prep|pron|conj|num|int|abbr|aux|modal|det|art|phr)\.?)\s+",
    re.IGNORECASE,
)
EXAMPLE_PATTERN = re.compile(
    r'<span class="x">(.*?)</span>', re.IGNORECASE | re.DOTALL
)
TITLE_PATTERN = re.compile(r"<title>(.*?)\s+-\s+", re.IGNORECASE | re.DOTALL)
POS_TITLE_PATTERN = re.compile(
    r"\b(noun|verb|adjective|adverb|preposition|pronoun|conjunction|"
    r"number|interjection|abbreviation|auxiliary|determiner|article|phrase)\b",
    re.IGNORECASE,
)
TAG_PATTERN = re.compile(r"<[^>]+>")
SPACE_PATTERN = re.compile(r"\s+")


def clean_text(value: str) -> str:
    value = TAG_PATTERN.sub("", value)
    value = html.unescape(value)
    value = value.replace("’", "'").replace("‘", "'")
    return SPACE_PATTERN.sub(" ", value).strip()


def normalize_pos(value: str) -> str:
    return POS_ALIASES.get(value.lower().replace(".", "").strip(), "other")


def split_meaning(meaning: str) -> list[dict[str, str]]:
    matches = list(POS_PATTERN.finditer(meaning or ""))
    if not matches:
        return [{"pos": "other", "definition": meaning or "暂无中文释义。"}]

    senses: list[dict[str, str]] = []
    for index, match in enumerate(matches):
        start = match.end()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(meaning)
        definition = meaning[start:end].strip("；; ")
        if not definition:
            continue
        sense = {
            "pos": normalize_pos(match.group(1)),
            "definition": definition,
        }
        duplicate = next(
            (item for item in senses if item["pos"] == sense["pos"]),
            None,
        )
        if duplicate:
            duplicate["definition"] += f"；{definition}"
        else:
            senses.append(sense)
    return senses or [{"pos": "other", "definition": meaning}]


def example_score(example: str, word: str) -> tuple[int, int]:
    normalized = example.lower()
    words = example.split()
    target = word.lower()
    contains_target = target in normalized or target.rstrip("e") in normalized
    length = len(words)
    penalty = 0
    if length < 3:
        penalty += 8
    if length > 18:
        penalty += (length - 18) * 2
    if any(marker in example for marker in ("[…] ", "Tatoeba", "Wiktionary")):
        penalty += 20
    if example.startswith(("a ", "an ", "the ")) and length < 5:
        penalty += 2
    return (0 if contains_target and 3 <= length <= 18 else 1, penalty + abs(length - 9))


def fetch_page(word: str, suffix: str) -> tuple[int, str]:
    encoded = quote(word.lower())
    url = f"{OXFORD_BASE}/{encoded}"
    if suffix:
        url += f"_{suffix}"
    request = Request(
        url,
        headers={
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 Chrome/131 Safari/537.36"
            ),
            "Accept-Language": "en-GB,en;q=0.9",
        },
    )
    try:
        with urlopen(request, timeout=25) as response:
            return response.status, response.read().decode("utf-8", errors="replace")
    except HTTPError as error:
        return error.code, ""
    except (URLError, TimeoutError):
        return 0, ""


def parse_page(content: str, word: str) -> dict[str, object] | None:
    title_match = TITLE_PATTERN.search(content)
    if not title_match:
        return None
    pos_match = POS_TITLE_PATTERN.search(clean_text(title_match.group(1)))
    if not pos_match:
        return None
    pos = normalize_pos(pos_match.group(1))
    examples = [
        clean_text(value)
        for value in EXAMPLE_PATTERN.findall(content)
        if clean_text(value)
    ]
    examples = sorted(
        set(examples),
        key=lambda example: example_score(example, word),
    )[:12]
    return {"pos": pos, "examples": examples}


def cache_path(word: str) -> Path:
    safe_name = re.sub(r"[^a-z0-9'-]+", "_", word.lower())
    return CACHE_DIR / f"{safe_name}.json"


def load_or_fetch(word: str, delay: float) -> dict[str, object]:
    path = cache_path(word)
    if path.exists():
        try:
            cached = json.loads(path.read_text(encoding="utf-8"))
            if cached.get("pages"):
                return cached
        except (OSError, json.JSONDecodeError):
            pass

    pages: dict[str, dict[str, object]] = {}
    for suffix in ("", "1", "2", "3", "4", "5", "6"):
        status, content = fetch_page(word, suffix)
        if status == 404 and suffix:
            break
        if status != 200:
            continue
        page = parse_page(content, word)
        if not page:
            continue
        pos = str(page["pos"])
        if pos not in pages:
            pages[pos] = {
                "pos": pos,
                "examples": page["examples"],
                "sourceUrl": (
                    f"{OXFORD_BASE}/{quote(word.lower())}"
                    + (f"_{suffix}" if suffix else "")
                ),
            }
        time.sleep(delay)

    cached = {"word": word, "pages": list(pages.values()), "fetchedAt": int(time.time())}
    if pages:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(cached, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
    return cached


def load_word_files() -> dict[str, list[dict[str, object]]]:
    files = sorted(DATA_DIR.glob("words-*.json"))
    return {
        path.name: json.loads(path.read_text(encoding="utf-8"))
        for path in files
    }


def target_words(files: dict[str, list[dict[str, object]]]) -> list[str]:
    words: set[str] = set()
    for entries in files.values():
        for entry in entries:
            if len(split_meaning(str(entry.get("meaning", "")))) > 1:
                words.add(str(entry["word"]))
    return sorted(words)


def enrich_entry(entry: dict[str, object], cache: dict[str, object]) -> None:
    senses = split_meaning(str(entry.get("meaning", "")))
    oxford_pages = {
        str(page["pos"]): page
        for page in cache.get("pages", [])
        if isinstance(page, dict)
    }

    if len(senses) == 1:
        example = str(entry.get("example", "")).strip()
        if example:
            senses[0].update(
                {
                    "example": example,
                    "exampleCn": str(entry.get("exampleCn", "")).strip(),
                    "source": "local",
                }
            )
    else:
        for sense in senses:
            page = oxford_pages.get(sense["pos"])
            examples = page.get("examples", []) if page else []
            if examples:
                sense.update(
                    {
                        "example": examples[0],
                        "source": "oxford",
                        "sourceUrl": page.get("sourceUrl"),
                    }
                )
    entry["senses"] = senses


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0)
    parser.add_argument("--concurrency", type=int, default=4)
    parser.add_argument("--delay", type=float, default=0.12)
    parser.add_argument(
        "--use-cache-only",
        action="store_true",
        help="Do not make network requests; apply existing cached examples.",
    )
    args = parser.parse_args()

    files = load_word_files()
    words = target_words(files)
    if args.limit:
        words = words[: args.limit]
    print(f"multi-sense words: {len(words)}", flush=True)

    caches: dict[str, dict[str, object]] = {}
    if args.use_cache_only:
        for word in words:
            path = cache_path(word)
            if path.exists():
                caches[word] = json.loads(path.read_text(encoding="utf-8"))
    else:
        with ThreadPoolExecutor(max_workers=max(1, args.concurrency)) as pool:
            futures = {
                pool.submit(load_or_fetch, word, args.delay): word
                for word in words
            }
            for index, future in enumerate(as_completed(futures), 1):
                word = futures[future]
                try:
                    caches[word] = future.result()
                except Exception as error:
                    print(f"warning: {word}: {error}", flush=True)
                    caches[word] = {"word": word, "pages": []}
                if index % 100 == 0 or index == len(words):
                    print(f"fetched {index}/{len(words)}", flush=True)

    for file_name, entries in files.items():
        for entry in entries:
            cache = caches.get(str(entry["word"]))
            if cache:
                enrich_entry(entry, cache)
        with (DATA_DIR / file_name).open("w", encoding="utf-8") as handle:
            json.dump(entries, handle, ensure_ascii=False, separators=(",", ":"))
        print(f"updated {file_name}: {len(entries)}", flush=True)


if __name__ == "__main__":
    main()
