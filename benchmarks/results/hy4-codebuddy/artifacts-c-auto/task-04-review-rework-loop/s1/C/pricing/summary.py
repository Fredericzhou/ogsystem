from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    cent = Decimal("0.01")
    # str() keeps decimal intent for floats (e.g. 1.005 -> "1.005") and passes
    # Decimal inputs through unchanged.
    amounts = [Decimal(str(value)) for value in values]
    count = len(amounts)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    raw_total = sum(amounts, Decimal("0"))
    total = raw_total.quantize(cent, rounding=ROUND_HALF_UP)
    average = (raw_total / count).quantize(cent, rounding=ROUND_HALF_UP)
    return {"count": count, "total": float(total), "average": float(average)}
