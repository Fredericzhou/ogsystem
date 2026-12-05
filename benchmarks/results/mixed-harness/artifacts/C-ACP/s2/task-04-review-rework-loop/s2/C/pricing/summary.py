from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENTS = Decimal("0.01")


def _to_decimal(value: float) -> Decimal:
    """Convert a numeric value to a Decimal without binary-float noise."""
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    decimals = [_to_decimal(value) for value in values]
    count = len(decimals)

    if count == 0:
        return {
            "count": 0,
            "total": float(Decimal("0.00")),
            "average": float(Decimal("0.00")),
        }

    raw_total = sum(decimals, Decimal("0"))
    total = raw_total.quantize(_CENTS, rounding=ROUND_HALF_UP)
    average = (raw_total / Decimal(count)).quantize(
        _CENTS, rounding=ROUND_HALF_UP
    )

    return {
        "count": count,
        "total": float(total),
        "average": float(average),
    }
