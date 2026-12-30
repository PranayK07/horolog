"""Ground time restrictions in the user's words, never the model's guess."""

from __future__ import annotations

import re
from dataclasses import dataclass

# Reject durations such as "at least 2 hours" and "after 15 minutes".
_CLOCK = (
    r"(?:noon|midday|midnight|(?:[01]?\d|2[0-3])(?::[0-5]\d)?(?:\s*[ap]\.?m\.?)?)"
    r"(?![\w:]|\s*(?:min(?:ute)?s?|hours?|hrs?|[hm])\b)"
)
_RANGE = re.compile(
    rf"\b(?P<kind>between|from)\s+(?P<a>{_CLOCK})\s*(?:and|to|until|[-\u2013\u2014])\s*(?P<b>{_CLOCK})"
)
_BARE_RANGE = re.compile(rf"\b(?P<a>{_CLOCK})\s*(?:to|[-\u2013\u2014])\s*(?P<b>{_CLOCK})")
_BOUND = re.compile(
    r"\b(?P<how>no earlier than|not before|at or after|no sooner than|at the earliest|"
    r"no later than|not after|at or before|by|before|prior to|until|through|"
    r"starting (?:at|from)|start(?:s|ing)?|from|after|past|around|about|near|at|exactly)"
    rf"\s+(?P<clock>{_CLOCK})"
)
_UNMARKED = re.compile(rf"\b({_CLOCK})")
_DURATION = re.compile(
    r"\b(?P<n>\d+(?:\.\d+)?)\s*[- ]?\s*(?P<unit>hours?|hrs?|h|minutes?|mins?|m)\b"
)
_SEP = re.compile(r"[;\n]+|\.(?=\s)|,\s*(?:and\s+)?|\s+and\s+|\s+then\s+")


@dataclass
class Bounds:
    at: int | None = None
    after: int | None = None
    before: int | None = None
    preferred: int | None = None
    minutes: int | None = None


def _clock(raw: str, hint: str = "") -> int:
    raw = raw.replace(" ", "").replace(".", "")
    if raw in ("noon", "midday"):
        return 720
    if raw == "midnight":
        return 0
    parts = raw.rstrip("apm").split(":")
    hour = int(parts[0])
    if raw.endswith("m"):
        hour = hour % 12 + 12 * int("p" in raw)
    elif hour < 12 and (hint == "pm" or (not hint and 1 <= hour <= 6 and not raw.startswith("0"))):
        hour += 12
    return hour * 60 + (int(parts[1]) if len(parts) > 1 else 0)


def _clean(value: str) -> str:
    return " ".join(value.lower().replace("\u2019", "'").split())


def source_clause(goals: str, quote: str, title: str, index: int, count: int) -> str:
    """Use an exact source quote. Match a clause by title if the model paraphrased."""
    whole = _clean(goals)
    if count == 1:
        return whole
    source = _clean(quote).strip(" .;,-")
    # Keep "between 10 and 11" together when separating multiple tasks.
    marked = _RANGE.sub(lambda match: match[0].replace(" and ", " & "), goals.lower())
    clauses = [s for c in _SEP.split(marked) if (s := _clean(c).replace(" & ", " and "))]
    if source and source in whole and source != whole:
        containing = [c for c in clauses if source in c]
        return containing[0] if len(containing) == 1 else source
    words = set(re.findall(r"\b\w{3,}", title.lower())) - {"the", "for", "and"}
    scores = [len(words.intersection(re.findall(r"\b\w{3,}", c))) for c in clauses]
    if scores and max(scores) > 0 and scores.count(max(scores)) == 1:
        return clauses[scores.index(max(scores))]
    return clauses[index] if len(clauses) == count else ""


def parse_bounds(clause: str) -> Bounds:
    """Interpret supported clock phrases without inferring that a task must start now."""
    text = _clean(clause)
    result = Bounds()
    durations = list(_DURATION.finditer(text))
    if len(durations) == 1:
        match = durations[0]
        n = float(match["n"])
        if n <= 1440:
            minutes = round(n * (60 if match["unit"].startswith("h") else 1))
            if 0 < minutes <= 1440:
                result.minutes = minutes
    span = _RANGE.search(text)
    # A bare time range such as "9-9:45 PM" specifies an exact appointment.
    # Avoid treating a date or an estimated duration such as "2-3 hours" as one.
    if not span:
        standalone = _BARE_RANGE.search(text)
        if standalone and re.search(r"[ap]\.?m|:", standalone[0]):
            span = standalone
    if span:
        a, b = span["a"], span["b"]
        stop = _clock(b) or 1440
        start = _clock(a)
        if not re.search("[ap]", a) and stop <= 720:
            start = _clock(a, "am")
        if not re.search("[ap]", a) and stop > 720 and start < 720 and start + 720 < stop:
            start += 720
        if not re.search("[ap]", b) and stop <= start and stop + 720 <= 1440:
            stop += 720
        result.after, result.before = start, stop
        if span.re == _BARE_RANGE or span["kind"] == "from":
            result.at = start
            if 0 < stop - start <= 1440 and result.minutes is None:
                result.minutes = stop - start
        text = text[: span.start()] + " " + text[span.end() :]

    words = list(_BOUND.finditer(text))
    for match in words:
        how = match["how"]
        value = _clock(match["clock"])
        if how in {
            "by",
            "before",
            "until",
            "prior to",
            "no later than",
            "not after",
            "at or before",
            "through",
        }:
            result.before = value or 1440
        elif how in {"around", "about", "near"}:
            result.preferred = value
        elif how in {"at", "start", "starts", "starting", "starting at", "exactly"}:
            result.at = value
        else:
            result.after = value

    if not words and not span:
        for match in _UNMARKED.finditer(text):
            raw = match[1]
            if ":" in raw or raw.rstrip(".").endswith("m") or raw in ("noon", "midnight"):
                result.at = _clock(raw)
                break

    if result.at is None and result.after is None and result.before is None:
        if "after lunch" in text:
            result.after = 13 * 60
        elif "before lunch" in text or "morning" in text:
            result.before = 12 * 60
        elif "afternoon" in text:
            result.after, result.before = 12 * 60, 18 * 60
        elif "evening" in text or "tonight" in text:
            result.after = 17 * 60
    return result
