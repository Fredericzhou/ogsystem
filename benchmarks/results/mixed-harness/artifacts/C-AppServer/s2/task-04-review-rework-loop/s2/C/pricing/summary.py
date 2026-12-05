from typing import Iterable
from decimal import Decimal, ROUND_HALF_UP


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    items = [Decimal(str(value)) for value in values]
    count = len(items)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    cents = Decimal("0.01")
    total = sum(items, Decimal("0")).quantize(cents, rounding=ROUND_HALF_UP)
    average = (sum(items, Decimal("0")) / count).quantize(
        cents, rounding=ROUND_HALF_UP
    )

    return {"count": count, "total": float(total), "average": float(average)}
