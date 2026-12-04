from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENT = Decimal("0.01")


def _round_cents(value: Decimal) -> float:
    """Round a Decimal value to cents using decimal half-up rounding."""
    return float(value.quantize(_CENT, rounding=ROUND_HALF_UP))


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    count = 0
    total = Decimal("0")

    for value in values:
        total += Decimal(str(value))
        count += 1

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    average = total / count
    return {
        "count": count,
        "total": _round_cents(total),
        "average": _round_cents(average),
    }
