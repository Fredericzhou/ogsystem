from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


_CENT = Decimal("0.01")
_ONE = Decimal("1")


def _as_decimal(value: object, name: str) -> Decimal:
    """Convert a numeric input to Decimal, rejecting invalid values."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a number")

    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise ValueError(f"{name} must be a finite number") from None

    if not number.is_finite():
        raise ValueError(f"{name} must be a finite number")

    return number


def _round_cents(value: Decimal) -> Decimal:
    """Round a Decimal to cents using half-up, independent of context size."""
    with localcontext() as context:
        context.prec = max(28, value.adjusted() + 3)
        return value.quantize(_CENT, rounding=ROUND_HALF_UP)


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

    discounted = amount_decimal * (_ONE - rate_decimal)
    rounded = _round_cents(discounted)
    return float(rounded)
