from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


_CENT = Decimal("0.01")


def _to_decimal(value: float | int | Decimal) -> Decimal:
    """Convert a numeric value to Decimal without inheriting float noise."""
    return value if isinstance(value, Decimal) else Decimal(str(value))


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    items = [_to_decimal(value) for value in values]
    count = len(items)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    raw_total = sum(items, Decimal("0"))
    total = raw_total.quantize(_CENT, rounding=ROUND_HALF_UP)
    average = (raw_total / Decimal(count)).quantize(_CENT, rounding=ROUND_HALF_UP)

    return {
        "count": count,
        "total": float(total),
        "average": float(average),
    }
