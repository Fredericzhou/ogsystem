from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext
from numbers import Real


_CENT = Decimal("0.01")
_ZERO = Decimal("0")
_ONE = Decimal("1")


def _as_finite_decimal(value: object, name: str) -> Decimal:
    """Convert a numeric value to an exact, finite Decimal."""
    if isinstance(value, bool) or not isinstance(value, (Real, Decimal)):
        raise ValueError(f"{name} must be a real number")

    try:
        # str() preserves the user's decimal representation instead of the
        # binary floating-point approximation (e.g. 1.005 -> Decimal("1.005")).
        number = value if isinstance(value, Decimal) else Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a real number") from exc

    if not number.is_finite():
        raise ValueError(f"{name} must be finite")

    return number


def _digits_needed(value: Decimal) -> int:
    """Estimate the significant digits required to work with value exactly."""
    _, digits, _ = value.as_tuple()
    return max(len(digits), value.adjusted() + 1, 1)


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _as_finite_decimal(amount, "amount")
    rate_decimal = _as_finite_decimal(rate, "rate")

    if amount_decimal < _ZERO:
        raise ValueError("amount must be non-negative")
    if not (_ZERO <= rate_decimal <= _ONE):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Widen the working precision so large amounts and long decimal inputs do
    # not trigger decimal.InvalidOperation while quantizing to cents.
    with localcontext() as context:
        context.prec = max(
            28,
            _digits_needed(amount_decimal) + _digits_needed(rate_decimal) + 4,
        )
        discounted = amount_decimal * (_ONE - rate_decimal)
        rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)

    return float(rounded)
