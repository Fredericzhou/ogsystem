from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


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


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _to_decimal(amount)
    rate_decimal = _to_decimal(rate)

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_decimal * (Decimal("1") - rate_decimal)
    return float(discounted.quantize(_CENT, rounding=ROUND_HALF_UP))
