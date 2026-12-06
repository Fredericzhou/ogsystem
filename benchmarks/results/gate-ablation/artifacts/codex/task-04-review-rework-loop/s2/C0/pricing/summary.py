from typing import Iterable
from decimal import Decimal, ROUND_HALF_UP


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    count = 0
    total = Decimal("0")

    for value in values:
        # Convert through text so binary float representation does not affect
        # decimal rounding, while Decimal inputs retain their decimal value.
        total += Decimal(str(value))
        count += 1

    cent = Decimal("0.01")
    rounded_total = total.quantize(cent, rounding=ROUND_HALF_UP)
    average = (
        (total / count).quantize(cent, rounding=ROUND_HALF_UP)
        if count
        else Decimal("0.00")
    )

    return {
        "count": count,
        "total": float(rounded_total),
        "average": float(average),
    }
