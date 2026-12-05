from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Use the input's decimal spelling so values such as 1.005 retain their
    # intended decimal value instead of a binary float approximation.
    def as_decimal(value: object) -> Decimal:
        if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
            raise ValueError("amount and rate must be finite numbers")
        try:
            result = Decimal(str(value))
        except (InvalidOperation, ValueError, TypeError):
            raise ValueError("amount and rate must be finite numbers") from None
        if not result.is_finite():
            raise ValueError("amount and rate must be finite numbers")
        return result

    decimal_amount = as_decimal(amount)
    decimal_rate = as_decimal(rate)

    if decimal_amount < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= decimal_rate <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Decimal arithmetic uses the active context. Expand it to preserve the
    # exact product and enough integral digits for cent quantization, including
    # large finite values that exceed the default precision of 28 digits.
    precision = max(
        28,
        len(decimal_amount.as_tuple().digits)
        + len(decimal_rate.as_tuple().digits)
        + 2,
        decimal_amount.adjusted() + 3,
    )
    try:
        with localcontext() as context:
            context.prec = precision
            discounted = (decimal_amount * (Decimal(1) - decimal_rate)).quantize(
                Decimal("0.01"), rounding=ROUND_HALF_UP
            )
    except InvalidOperation:
        raise ValueError("amount is too large to round to cents") from None
    return float(discounted)
