from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


_CENT = Decimal("0.01")


def _to_finite_decimal(value: object, name: str) -> Decimal:
    """Return value as a finite Decimal, or raise ValueError."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a finite number")

    try:
        # str() keeps the decimal value the caller wrote rather than exposing
        # binary floating-point artifacts (e.g. Decimal(2.675) is not 2.675).
        result = Decimal(str(value))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"{name} must be a finite number") from exc

    if not result.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return result


def _round_to_cents(value: Decimal) -> Decimal:
    """Round value to cents using decimal half-up, without context overflow."""
    digits = len(value.as_tuple().digits)
    adjusted = value.adjusted() if value != 0 else 0
    with localcontext() as context:
        context.prec = max(28, digits + 10, adjusted + 10)
        rounded = value.quantize(_CENT, rounding=ROUND_HALF_UP)
    # Avoid returning a negative zero for a non-negative amount.
    return abs(rounded) if rounded == 0 else rounded


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _to_finite_decimal(amount, "amount")
    rate_decimal = _to_finite_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    amount_digits = len(amount_decimal.as_tuple().digits)
    rate_exponent = rate_decimal.as_tuple().exponent
    factor_digits = max(len(rate_decimal.as_tuple().digits), 1)
    if rate_exponent < 0:
        factor_digits = max(factor_digits, -rate_exponent + 1)

    with localcontext() as context:
        # Compute 1 - rate exactly; a small rate can still produce many
        # significant digits (for example 1 - Decimal("1E-28")).
        context.prec = max(28, factor_digits + 5)
        factor = Decimal("1") - rate_decimal

        # Leave room for the integer part and two decimal places so that the
        # multiplication itself is not rounded by the context.
        digits = amount_digits + len(factor.as_tuple().digits)
        adjusted = max(
            amount_decimal.adjusted() if amount_decimal != 0 else 0,
            factor.adjusted() if factor != 0 else 0,
        )
        context.prec = max(28, digits + 10, adjusted + 10)
        discounted = amount_decimal * factor
        rounded = _round_to_cents(discounted)

    return float(rounded)
