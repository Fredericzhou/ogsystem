from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


_CENT = Decimal("0.01")


def _to_decimal(value: float | int | Decimal) -> Decimal:
    """Convert a numeric value to Decimal without float binary artefacts."""
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _to_cents(value: Decimal) -> Decimal:
    """Round a Decimal value to cents using half-up rounding."""
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    items = list(values)
    count = len(items)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    total = sum((_to_decimal(value) for value in items), Decimal("0"))
    average = total / count

    return {
        "count": count,
        "total": float(_to_cents(total)),
        "average": float(_to_cents(average)),
    }
