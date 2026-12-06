from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    values = list(values)
    count = len(values)
    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    cent = Decimal("0.01")
    total = sum((Decimal(str(value)) for value in values), Decimal("0"))
    average = total / count

    return {
        "count": count,
        "total": float(total.quantize(cent, rounding=ROUND_HALF_UP)),
        "average": float(average.quantize(cent, rounding=ROUND_HALF_UP)),
    }
