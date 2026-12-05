from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext
from math import isfinite


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Accept the numeric types promised by the API and reject booleans, which
    # Python otherwise treats as integers. Converting through str preserves a
    # caller's decimal spelling instead of importing a float's binary value.
    def as_decimal(value: object) -> Decimal:
        if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
            raise ValueError("amount and rate must be finite numbers")
        try:
            result = Decimal(str(value))
        except (InvalidOperation, TypeError, ValueError):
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

    # Decimal's default precision can round the product or fail while
    # quantizing a large valid amount. Size the context for the exact product
    # and cents rounding, including large magnitudes and long rate decimals.
    amount_digits = len(decimal_amount.as_tuple().digits)
    rate_digits = len(decimal_rate.as_tuple().digits)
    precision = max(
        28,
        amount_digits + rate_digits + 4,
        decimal_amount.adjusted() + rate_digits + 4 if decimal_amount else 4,
    )
    with localcontext() as context:
        context.prec = precision
        discounted = decimal_amount * (Decimal(1) - decimal_rate)
        rounded = discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    result = float(rounded)
    if not isfinite(result):
        raise ValueError("discounted amount is outside the supported range")
    return result
