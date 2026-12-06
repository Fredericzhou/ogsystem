from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

_CENT = Decimal("0.01")


def _to_decimal(value: object, name: str) -> Decimal:
    """Convert a numeric input to a finite Decimal, rejecting other types."""
    if isinstance(value, (bool, str, bytes, bytearray)):
        raise ValueError(f"{name} must be a finite number")
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a finite number") from exc
    if not number.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return number


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_dec = _to_decimal(amount, "amount")
    rate_dec = _to_decimal(rate, "rate")

    if amount_dec < 0:
        raise ValueError("amount must be non-negative")
    if rate_dec < 0 or rate_dec > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (Decimal(1) - rate_dec)
    return float(discounted.quantize(_CENT, rounding=ROUND_HALF_UP))
