from decimal import Decimal, DecimalException, ROUND_HALF_UP, localcontext


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _as_decimal(amount, "amount")
    rate_decimal = _as_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= rate_decimal <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # Decimal's default precision can reject large amounts when quantizing to
    # cents. Size the context for both the product and its integer digits.
    precision = max(
        28,
        len(amount_decimal.as_tuple().digits)
        + len(rate_decimal.as_tuple().digits)
        + 4,
        amount_decimal.adjusted() + 4 if amount_decimal else 4,
    )
    try:
        with localcontext() as context:
            context.prec = precision
            discounted = amount_decimal * (Decimal(1) - rate_decimal)
            rounded = discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except DecimalException as exc:
        raise ValueError("amount and rate must be finite numeric values") from exc

    try:
        result = float(rounded)
    except OverflowError as exc:
        raise ValueError("discounted amount is outside the supported range") from exc
    if result == float("inf"):
        raise ValueError("discounted amount is outside the supported range")
    return result


def _as_decimal(value: float, name: str) -> Decimal:
    """Convert supported numeric inputs without importing float artifacts."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a finite numeric value")

    try:
        result = Decimal(str(value))
    except (ValueError, TypeError, ArithmeticError) as exc:
        raise ValueError(f"{name} must be a finite numeric value") from exc
    if not result.is_finite():
        raise ValueError(f"{name} must be a finite numeric value")
    return result
