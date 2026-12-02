from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENTS = Decimal("0.01")


def _to_decimal(value: float) -> Decimal:
    """Convert a numeric value without introducing binary float noise."""
    return value if isinstance(value, Decimal) else Decimal(str(value))


def _round_cents(value: Decimal) -> float:
    return float(value.quantize(_CENTS, rounding=ROUND_HALF_UP))


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    amounts = [_to_decimal(value) for value in values]
    count = len(amounts)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum(amounts, Decimal("0"))
    average = total / count

    return {
        "count": count,
        "total": _round_cents(total),
        "average": _round_cents(average),
    }
