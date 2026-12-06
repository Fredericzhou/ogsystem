from typing import Iterable
from decimal import Decimal, ROUND_HALF_UP


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    cent = Decimal("0.01")
    total = Decimal("0")
    count = 0

    for value in values:
        # Converting through str preserves Decimal inputs and avoids importing
        # the binary approximation of a float into the decimal calculation.
        total += Decimal(str(value))
        count += 1

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    rounded_total = total.quantize(cent, rounding=ROUND_HALF_UP)
    average = (total / count).quantize(cent, rounding=ROUND_HALF_UP)
    return {
        "count": count,
        "total": float(rounded_total),
        "average": float(average),
    }
