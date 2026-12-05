from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    items = list(values)
    count = len(items)
    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    decimals = [
        value if isinstance(value, Decimal) else Decimal(str(value))
        for value in items
    ]
    total = sum(decimals, Decimal("0"))
    average = total / Decimal(count)
    cents = Decimal("0.01")

    return {
        "count": count,
        "total": float(total.quantize(cents, rounding=ROUND_HALF_UP)),
        "average": float(average.quantize(cents, rounding=ROUND_HALF_UP)),
    }
