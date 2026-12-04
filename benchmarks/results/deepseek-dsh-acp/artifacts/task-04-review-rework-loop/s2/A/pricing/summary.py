from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Iterable


_CENT = Decimal("0.01")


def _to_decimal(value: float) -> Decimal:
    """Convert a value to Decimal via its string form for decimal safety."""
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError(f"invalid numeric value: {value!r}") from exc
    if not result.is_finite():
        raise ValueError(f"invalid numeric value: {value!r}")
    return result


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    decimals = [_to_decimal(value) for value in values]
    count = len(decimals)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum(decimals, Decimal("0"))
    average = total / Decimal(count)

    return {
        "count": count,
        "total": float(total.quantize(_CENT, rounding=ROUND_HALF_UP)),
        "average": float(average.quantize(_CENT, rounding=ROUND_HALF_UP)),
    }
