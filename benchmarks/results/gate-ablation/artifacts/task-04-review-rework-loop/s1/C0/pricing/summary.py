from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    cent = Decimal("0.01")
    total = Decimal(0)
    count = 0

    for value in values:
        total += Decimal(str(value))
        count += 1

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    return {
        "count": count,
        "total": float(total.quantize(cent, rounding=ROUND_HALF_UP)),
        "average": float((total / count).quantize(cent, rounding=ROUND_HALF_UP)),
    }
