from typing import Iterable
from decimal import Decimal, ROUND_HALF_UP


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    total = Decimal("0")
    count = 0

    for value in values:
        # Converting through str avoids importing the binary approximation of
        # floats into the decimal calculation, and also preserves Decimal
        # inputs such as Decimal("1.20").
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
