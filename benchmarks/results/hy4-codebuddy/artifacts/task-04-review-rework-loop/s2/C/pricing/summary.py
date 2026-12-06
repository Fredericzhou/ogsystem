from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable


def summarize(values: Iterable[float]) -> dict[str, float | int]:
    """Return count, total, and average rounded to cents for values."""
    cent = Decimal("0.01")

    values = list(values)
    count = len(values)

    if count == 0:
        return {"count": 0, "total": 0.0, "average": 0.0}

    # Build Decimals from str so float inputs keep their intended decimal
    # value (e.g. 0.1 stays 0.1) and cent rounding is exact.
    total_dec = sum((Decimal(str(v)) for v in values), Decimal("0"))
    total = float(total_dec.quantize(cent, rounding=ROUND_HALF_UP))

    average = float((total_dec / count).quantize(cent, rounding=ROUND_HALF_UP))

    return {"count": count, "total": total, "average": average}
