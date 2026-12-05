from decimal import Decimal, localcontext


_CENT = Decimal("0.01")


def _to_decimal(value: object, name: str) -> Decimal:
    """Convert a numeric input to an exact ``Decimal`` or raise ``ValueError``."""
    if isinstance(value, bool):
        raise ValueError(f"{name} must be a number, not a boolean")

    if isinstance(value, Decimal):
        result = value
    elif isinstance(value, int):
        result = Decimal(value)
    elif isinstance(value, float):
        # str() avoids exposing the binary floating-point representation, so
        # 0.1 is treated as the decimal value 0.1.
        result = Decimal(str(value))
    else:
        raise ValueError(f"{name} must be a number")

    if not result.is_finite():
        raise ValueError(f"{name} must be finite")

    return result


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _to_decimal(amount, "amount")
    rate_decimal = _to_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Work with exact integer ratios so neither the discount calculation nor
    # the final cent rounding is affected by the current decimal context.
    try:
        amount_numerator, amount_denominator = amount_decimal.as_integer_ratio()
        rate_numerator, rate_denominator = rate_decimal.as_integer_ratio()
    except (OverflowError, ValueError) as exc:
        raise ValueError("amount and rate must produce a finite result") from exc

    numerator = amount_numerator * (rate_denominator - rate_numerator)
    denominator = amount_denominator * rate_denominator

    # Both values are non-negative, so decimal half-up is
    # floor(value * 100 + 1/2) cents.
    cents = (200 * numerator + denominator) // (2 * denominator)

    with localcontext() as context:
        context.prec = max(28, len(str(cents)) + 2)
        rounded = Decimal(cents) * _CENT

    return float(rounded)
