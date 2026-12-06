from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext

_CENT = Decimal("0.01")
_ZERO = Decimal(0)
_ONE = Decimal(1)


def _to_finite_decimal(name: str, value: int | float | Decimal) -> Decimal:
    """Convert a numeric input to Decimal, rejecting invalid values."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a finite number")
    try:
        converted = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a finite number") from exc
    if not converted.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return converted


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _to_finite_decimal("amount", amount)
    rate_decimal = _to_finite_decimal("rate", rate)

    if amount_decimal < _ZERO:
        raise ValueError("amount must be non-negative")
    if rate_decimal < _ZERO or rate_decimal > _ONE:
        raise ValueError("rate must be between 0 and 1 inclusive")

    amount_digits = len(amount_decimal.as_tuple().digits)
    rate_digits = len(rate_decimal.as_tuple().digits)
    rate_scale = max(0, -rate_decimal.as_tuple().exponent)

    # Keep both (1 - rate) and the multiplication exact, leaving the single
    # half-up quantize as the only rounding step.
    precision = max(28, amount_digits + rate_digits + rate_scale + 2)
    with localcontext() as context:
        context.prec = precision
        discounted = amount_decimal * (_ONE - rate_decimal)
        # Large magnitudes need extra digits to represent their cents exactly.
        context.prec = max(context.prec, max(0, discounted.adjusted()) + 4)
        rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)

    return float(rounded)
