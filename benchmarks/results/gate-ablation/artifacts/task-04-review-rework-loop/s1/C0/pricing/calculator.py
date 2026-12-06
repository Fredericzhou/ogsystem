from decimal import Decimal, ROUND_HALF_UP


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    if not isinstance(amount, (int, float, Decimal)) or not isinstance(
        rate, (int, float, Decimal)
    ):
        raise ValueError("amount and rate must be numeric")

    # Build Decimals from the decimal *string* form, not the binary float
    # value, so inputs like 1.005 keep their intended decimal digits.
    try:
        amount_dec = Decimal(str(amount))
        rate_dec = Decimal(str(rate))
    except (ArithmeticError, TypeError, ValueError) as exc:
        raise ValueError("amount and rate must be numeric") from exc

    if not amount_dec.is_finite() or not rate_dec.is_finite():
        raise ValueError("amount and rate must be finite")
    if amount_dec < 0:
        raise ValueError("amount must be non-negative")
    if rate_dec < 0 or rate_dec > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (Decimal(1) - rate_dec)
    return float(discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
