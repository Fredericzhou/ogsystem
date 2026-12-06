from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

_CENT = Decimal("0.01")


def _as_decimal(value: float | Decimal) -> Decimal:
    """Convert a value to Decimal without inheriting float binary error."""
    return value if isinstance(value, Decimal) else Decimal(str(value))


def _to_cents(value: Decimal) -> float:
    """Round a Decimal to cents using decimal half-up rounding."""
    return float(value.quantize(_CENT, rounding=ROUND_HALF_UP))


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    items = list(values)
    count = len(items)
    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum((_as_decimal(value) for value in items), Decimal("0"))
    return {
        "count": count,
        "total": _to_cents(total),
        "average": _to_cents(total / count),
    }
