from typing import Iterable
from decimal import Decimal, ROUND_HALF_UP


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    # Convert through str so binary floating point artifacts do not affect
    # cent rounding, while Decimal inputs retain their value.
    amounts = [value if isinstance(value, Decimal) else Decimal(str(value)) for value in values]
    count = len(amounts)
    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum(amounts, Decimal("0"))
    average = total / Decimal(count)
    cents = Decimal("0.01")
    total = total.quantize(cents, rounding=ROUND_HALF_UP)
    average = average.quantize(cents, rounding=ROUND_HALF_UP)
    return {"count": count, "total": float(total), "average": float(average)}
