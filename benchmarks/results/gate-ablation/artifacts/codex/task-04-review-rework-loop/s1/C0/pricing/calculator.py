from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Converting through str preserves the decimal value represented by normal
    # float inputs instead of exposing their binary approximation.
    try:
        decimal_amount = Decimal(str(amount))
        decimal_rate = Decimal(str(rate))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("amount and rate must be finite numbers") from None

    if not decimal_amount.is_finite() or not decimal_rate.is_finite():
        raise ValueError("amount and rate must be finite numbers")
    if decimal_amount < 0:
        raise ValueError("amount must be non-negative")
    if decimal_rate < 0 or decimal_rate > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Ensure multiplication and cent quantization work for large valid values.
    precision = max(
        28,
        decimal_amount.adjusted() + 3,
        len(decimal_amount.as_tuple().digits) + 10,
        len(decimal_rate.as_tuple().digits) + 10,
    )
    with localcontext() as context:
        context.prec = precision
        discounted = decimal_amount * (Decimal("1") - decimal_rate)
        rounded = discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return float(rounded)
