from decimal import Decimal, ROUND_HALF_UP, localcontext
from typing import Union


Number = Union[int, float, Decimal]
_CENT = Decimal("0.01")
_ONE = Decimal(1)


def _as_finite_decimal(name: str, value: Number) -> Decimal:
    """Coerce a numeric value to Decimal, rejecting bools and non-finite values."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a finite number")
    try:
        number = value if isinstance(value, Decimal) else Decimal(str(value))
    except (ValueError, TypeError):
        raise ValueError(f"{name} must be a finite number") from None
    if not number.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return number


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _as_finite_decimal("amount", amount)
    rate_decimal = _as_finite_decimal("rate", rate)

    if amount_decimal < 0:
        raise ValueError("amount must be a non-negative finite number")
    if rate_decimal < 0 or rate_decimal > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Use enough precision for an exact product and for the final quantization,
    # even when the amount is far larger than a float's integer precision.
    precision = max(
        28,
        len(amount_decimal.as_tuple().digits)
        + len(rate_decimal.as_tuple().digits)
        + 10,
        amount_decimal.adjusted() + 10,
    )
    with localcontext() as context:
        context.prec = precision
        discounted = amount_decimal * (_ONE - rate_decimal)
        rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)

    return float(rounded)
