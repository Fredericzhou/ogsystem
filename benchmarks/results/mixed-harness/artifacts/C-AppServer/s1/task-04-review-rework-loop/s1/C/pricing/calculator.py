from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext
from math import isfinite


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    def as_decimal(value: object, name: str) -> Decimal:
        # bool is an int subclass, but it is not a meaningful price or rate.
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"{name} must be a finite number")
        try:
            numeric = float(value)
            decimal_value = Decimal(str(value))
        except (OverflowError, TypeError, ValueError, InvalidOperation):
            raise ValueError(f"{name} must be a finite number") from None
        if not decimal_value.is_finite() or not isfinite(numeric):
            raise ValueError(f"{name} must be a finite number")
        return decimal_value

    decimal_amount = as_decimal(amount, "amount")
    decimal_rate = as_decimal(rate, "rate")

    if decimal_amount < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= decimal_rate <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Size the context for the input coefficients and the amount's integer
    # part, so the product is exact before rounding to cents, including for
    # large finite amounts.
    precision = max(
        28,
        len(decimal_amount.as_tuple().digits)
        + len(decimal_rate.as_tuple().digits)
        + max(0, decimal_amount.adjusted())
        + 10,
    )
    try:
        with localcontext() as context:
            context.prec = precision
            discounted = decimal_amount * (Decimal(1) - decimal_rate)
            rounded = discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        result = float(rounded)
    except (InvalidOperation, OverflowError):
        raise ValueError("discounted amount is outside the supported range") from None

    if not isfinite(result):
        raise ValueError("discounted amount is outside the supported range")
    return result
