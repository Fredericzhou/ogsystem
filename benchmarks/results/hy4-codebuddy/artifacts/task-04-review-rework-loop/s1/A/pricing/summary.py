from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    numbers = list(values)
    count = len(numbers)
    total = sum((Decimal(str(value)) for value in numbers), Decimal("0"))

    average = total / count if count else Decimal("0")
    cent = Decimal("0.01")
    return {
        "count": count,
        "total": float(total.quantize(cent, rounding=ROUND_HALF_UP)),
        "average": float(average.quantize(cent, rounding=ROUND_HALF_UP)),
    }
