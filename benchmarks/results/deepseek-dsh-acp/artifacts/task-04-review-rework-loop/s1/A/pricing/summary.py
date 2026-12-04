from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Iterable


_CENT = Decimal("0.01")


def _as_decimal(value: float) -> Decimal:
    """Convert a numeric input to Decimal without inheriting float noise."""
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError("values must contain finite numbers") from exc

    if not result.is_finite():
        raise ValueError("values must contain finite numbers")
    return result


def _round_to_cents(value: Decimal) -> Decimal:
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    decimals = [_as_decimal(value) for value in values]
    count = len(decimals)
    raw_total = sum(decimals, Decimal("0"))
    total = _round_to_cents(raw_total)
    average = _round_to_cents(raw_total / count) if count else Decimal("0.00")

    return {
        "count": count,
        "total": float(total),
        "average": float(average),
    }
