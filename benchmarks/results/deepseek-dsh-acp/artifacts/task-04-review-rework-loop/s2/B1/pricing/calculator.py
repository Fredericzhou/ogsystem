from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext

_CENT = Decimal("0.01")
_ONE = Decimal("1")


def _to_decimal(value: object, name: str) -> Decimal:
    """Convert value to a finite Decimal, rejecting unusable input."""
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError, OverflowError) as exc:
        raise ValueError(f"{name} must be a finite number") from exc
    if not result.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return result


def _precision_for(*values: Decimal) -> int:
    """Return a context precision large enough for exact decimal arithmetic."""
    needed = 28
    for value in values:
        digits = value.as_tuple().digits
        # Significant digits, including any integer part and small exponents.
        needed += max(len(digits), value.adjusted() + 1, -value.as_tuple().exponent)
    return needed + 10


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

    with localcontext() as ctx:
        # Use enough precision that the multiplication and subtraction are exact;
        # the final quantize is the only rounding step.
        ctx.prec = _precision_for(amount_decimal, rate_decimal)
        discounted = amount_decimal * (_ONE - rate_decimal)
        rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)

    return float(rounded)
