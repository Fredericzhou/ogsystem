from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    amounts = [Decimal(str(value)) for value in values]
    count = len(amounts)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum(amounts, Decimal(0))
    average = total / count
    cent = Decimal("0.01")

    return {
        "count": count,
        "total": float(total.quantize(cent, rounding=ROUND_HALF_UP)),
        "average": float(average.quantize(cent, rounding=ROUND_HALF_UP)),
    }
