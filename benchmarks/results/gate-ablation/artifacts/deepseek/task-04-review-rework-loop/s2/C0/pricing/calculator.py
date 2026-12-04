from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext
from numbers import Real

_CENT = Decimal("0.01")
_ONE = Decimal("1")


def _as_decimal(value: object, name: str) -> Decimal:
    """Return *value* as a finite Decimal, rejecting invalid inputs."""
    if isinstance(value, bool) or not isinstance(value, (Real, Decimal)):
        raise ValueError(f"{name} must be a finite number")

    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError(f"{name} must be a finite number") from None

    if not result.is_finite():
        raise ValueError(f"{name} must be a finite number")

    return result


def _precision_for(amount: Decimal, rate: Decimal) -> int:
    """Return a precision large enough to compute and round the result."""
    # Account for the exponent as well as the significand: subtracting a
    # rate with many decimal places from 1 can need many significant digits.
    amount_parts = amount.as_tuple()
    rate_parts = rate.as_tuple()
    input_precision = (
        len(amount_parts.digits)
        + abs(amount_parts.exponent)
        + len(rate_parts.digits)
        + abs(rate_parts.exponent)
    )

    # The product and the quantized result must also fit in the context.
    product_digits = len(amount_parts.digits) + len(rate_parts.digits)
    integer_digits = max(amount.adjusted() + 1, 0)

    return max(
        28,
        input_precision + 4,
        product_digits + 10,
        integer_digits + 12,
    )


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _as_decimal(amount, "amount")
    rate_decimal = _as_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > _ONE:
        raise ValueError("rate must be between 0 and 1 inclusive")

    with localcontext() as context:
        context.prec = _precision_for(amount_decimal, rate_decimal)
        discounted = amount_decimal * (_ONE - rate_decimal)
        rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)

    return float(rounded)
