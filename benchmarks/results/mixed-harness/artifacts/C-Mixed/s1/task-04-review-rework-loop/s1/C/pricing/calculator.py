from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    def as_decimal(value: object) -> Decimal:
        # bool is an int subclass, but is not a meaningful monetary input.
        if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
            raise ValueError("amount and rate must be finite numbers")
        try:
            # Using str avoids importing the binary approximation of a float
            # into the decimal calculation (for example, 2.675).
            number = Decimal(str(value))
        except (InvalidOperation, ValueError):
            raise ValueError("amount and rate must be finite numbers") from None
        if not number.is_finite():
            raise ValueError("amount and rate must be finite numbers")
        return number

    decimal_amount = as_decimal(amount)
    decimal_rate = as_decimal(rate)

    if decimal_amount < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= decimal_rate <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Include exponent sizes so tiny values can be quantized to cents and large
    # values can be multiplied without rounding away significant digits.
    precision = max(
        28,
        len(decimal_amount.as_tuple().digits)
        + abs(decimal_amount.as_tuple().exponent)
        + len(decimal_rate.as_tuple().digits)
        + abs(decimal_rate.as_tuple().exponent)
        + 8,
    )
    try:
        with localcontext() as context:
            context.prec = precision
            discounted = decimal_amount * (Decimal(1) - decimal_rate)
            rounded = discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        result = float(rounded)
    except (InvalidOperation, OverflowError):
        raise ValueError("discounted amount is outside the supported range") from None

    if not result < float("inf"):
        raise ValueError("discounted amount is outside the supported range")
    return result
