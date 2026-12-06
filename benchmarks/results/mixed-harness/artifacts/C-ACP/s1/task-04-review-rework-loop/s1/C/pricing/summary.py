from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENT = Decimal("0.01")


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    numbers = list(values)
    count = len(numbers)
    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum((Decimal(str(value)) for value in numbers), Decimal("0"))
    average = total / Decimal(count)

    return {
        "count": count,
        "total": float(total.quantize(_CENT, rounding=ROUND_HALF_UP)),
        "average": float(average.quantize(_CENT, rounding=ROUND_HALF_UP)),
    }
