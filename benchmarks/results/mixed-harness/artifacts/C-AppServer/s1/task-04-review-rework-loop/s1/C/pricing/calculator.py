from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    def as_decimal(value: object, name: str) -> Decimal:
        # Reject strings and booleans even though Decimal can parse strings
        # and bool is a subclass of int.
        if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
            raise ValueError(f"{name} must be a finite number")
        try:
            number = Decimal(str(value))
        except (InvalidOperation, TypeError, ValueError):
            raise ValueError(f"{name} must be a finite number") from None
        if not number.is_finite():
            raise ValueError(f"{name} must be a finite number")
        return number

    amount_decimal = as_decimal(amount, "amount")
    rate_decimal = as_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= rate_decimal <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Keep the product exact before rounding, and leave enough precision for
    # quantize to cents even when the amount has many integer digits.
    precision = max(
        28,
        len(amount_decimal.as_tuple().digits)
        + len(rate_decimal.as_tuple().digits)
        + 4,
        amount_decimal.adjusted() + 3,
        len(rate_decimal.as_tuple().digits) + 2,
    )
    with localcontext() as context:
        context.prec = precision
        discounted = amount_decimal * (Decimal(1) - rate_decimal)
        rounded = discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    return float(rounded)
