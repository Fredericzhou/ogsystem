from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENT = Decimal("0.01")


def _round_cents(value: Decimal) -> Decimal:
    """Round a Decimal value to cents using decimal half-up rounding."""
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    # Convert through str so plain floats and Decimal cent values alike keep
    # their exact decimal representation instead of binary float artifacts.
    amounts = [Decimal(str(value)) for value in values]
    count = len(amounts)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    raw_total = sum(amounts, Decimal(0))
    return {
        "count": count,
        "total": float(_round_cents(raw_total)),
        "average": float(_round_cents(raw_total / Decimal(count))),
    }
