from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

_CENT = Decimal("0.01")
_ZERO = Decimal(0)
_ONE = Decimal(1)


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Build Decimals from the shortest decimal representation of the floats so
    # binary-float artifacts don't corrupt half-up cent rounding.
    try:
        amount_dec = Decimal(str(amount))
        rate_dec = Decimal(str(rate))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError("amount and rate must be finite numbers") from exc

    if not amount_dec.is_finite() or not rate_dec.is_finite():
        raise ValueError("amount and rate must be finite numbers")
    if amount_dec < _ZERO:
        raise ValueError("amount must be non-negative")
    if not _ZERO <= rate_dec <= _ONE:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (_ONE - rate_dec)
    return float(discounted.quantize(_CENT, rounding=ROUND_HALF_UP))
