import math
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


_CENT = Decimal("0.01")
_ONE = Decimal("1")


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    if (
        isinstance(amount, bool)
        or not isinstance(amount, (int, float, Decimal))
        or isinstance(rate, bool)
        or not isinstance(rate, (int, float, Decimal))
    ):
        raise ValueError("amount and rate must be numbers")

    decimal_amount = Decimal(str(amount))
    decimal_rate = Decimal(str(rate))
    if not decimal_amount.is_finite() or decimal_amount < 0:
        raise ValueError("amount must be finite and non-negative")
    if not decimal_rate.is_finite() or not 0 <= decimal_rate <= 1:
        raise ValueError("rate must be finite and between 0 and 1")

    # Decimal's default precision can round the product before it is rounded
    # to cents. Size the context for the exact intermediate and cent result.
    precision = max(
        28,
        len(decimal_amount.as_tuple().digits)
        + len(decimal_rate.as_tuple().digits)
        + max(0, decimal_amount.adjusted())
        + 4,
    )
    try:
        with localcontext() as context:
            context.prec = precision
            discounted = decimal_amount * (_ONE - decimal_rate)
            rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)
    except (InvalidOperation, OverflowError) as exc:
        raise ValueError("discounted amount is outside the supported range") from exc

    result = float(rounded)
    if not math.isfinite(result):
        raise ValueError("discounted amount is outside the supported range")
    return result
