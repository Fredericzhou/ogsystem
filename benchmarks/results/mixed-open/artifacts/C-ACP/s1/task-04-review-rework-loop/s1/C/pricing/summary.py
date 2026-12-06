from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENT = Decimal("0.01")


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    count = 0
    raw_total = Decimal(0)

    for value in values:
        raw_total += value if isinstance(value, Decimal) else Decimal(str(value))
        count += 1

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = raw_total.quantize(_CENT, rounding=ROUND_HALF_UP)
    average = (raw_total / count).quantize(_CENT, rounding=ROUND_HALF_UP)

    return {"count": count, "total": float(total), "average": float(average)}
