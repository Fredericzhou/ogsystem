from decimal import Decimal, ROUND_HALF_UP
from numbers import Real


def _decimal(value: object, name: str) -> Decimal:
    """Convert supported numeric input without inheriting binary float error."""
    # bool is a Real, but it is not a meaningful monetary amount or rate.
    if isinstance(value, bool) or not isinstance(value, (Real, Decimal)):
        raise ValueError(f"{name} must be a finite number")

    try:
        result = value if isinstance(value, Decimal) else Decimal(str(value))
    except (ArithmeticError, ValueError, TypeError):
        raise ValueError(f"{name} must be a finite number") from None

    if not result.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return result


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _decimal(amount, "amount")
    rate_decimal = _decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal("0") <= rate_decimal <= Decimal("1"):
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_decimal * (Decimal("1") - rate_decimal)
    return float(discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
