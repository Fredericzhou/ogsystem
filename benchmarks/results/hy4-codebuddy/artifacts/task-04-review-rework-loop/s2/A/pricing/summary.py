from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

from .calculator import _to_decimal


_CENT = Decimal("0.01")


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    decimals = [_to_decimal(value) for value in values]
    count = len(decimals)
    total = sum(decimals, Decimal(0))

    return {
        "count": count,
        "total": float(total.quantize(_CENT, rounding=ROUND_HALF_UP)),
        "average": float((total / count).quantize(_CENT, rounding=ROUND_HALF_UP))
        if count
        else 0.0,
    }
