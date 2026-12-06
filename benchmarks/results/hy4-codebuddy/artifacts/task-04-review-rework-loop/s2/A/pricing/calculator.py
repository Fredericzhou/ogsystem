from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


_CENT = Decimal("0.01")


def _to_decimal(value: float) -> Decimal:
    """Convert a number to Decimal via its string form to avoid binary artifacts."""
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid number: {value!r}") from exc
    if not result.is_finite():
        raise ValueError(f"Number must be finite: {value!r}")
    return result


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_dec = _to_decimal(amount)
    rate_dec = _to_decimal(rate)

    if amount_dec < 0:
        raise ValueError("amount must be non-negative")
    if not (Decimal(0) <= rate_dec <= Decimal(1)):
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (Decimal(1) - rate_dec)
    return float(discounted.quantize(_CENT, rounding=ROUND_HALF_UP))
