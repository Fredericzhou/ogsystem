from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    total = Decimal("0")
    count = 0

    for value in values:
        # str() preserves the decimal value users intended when passing either
        # floats or Decimal instances, without importing a float's binary tail.
        total += Decimal(str(value))
        count += 1

    cents = Decimal("0.01")
    rounded_total = total.quantize(cents, rounding=ROUND_HALF_UP)
    average = (total / count).quantize(cents, rounding=ROUND_HALF_UP) if count else Decimal("0.00")

    return {
        "count": count,
        "total": float(rounded_total),
        "average": float(average),
    }
