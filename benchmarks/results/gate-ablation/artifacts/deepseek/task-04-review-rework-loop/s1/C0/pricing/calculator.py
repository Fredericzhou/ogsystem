from decimal import Decimal, InvalidOperation, ROUND_HALF_UP, localcontext


_CENT = Decimal("0.01")


def _as_finite_decimal(value: object, name: str) -> Decimal:
    """Convert a supported numeric value to a finite Decimal.

    Floats are converted from their shortest decimal representation rather
    than their binary expansion so that values such as 1.005 behave the way
    callers expect for money calculations.
    """
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a real number")

    if isinstance(value, Decimal):
        result = value
    elif isinstance(value, int):
        result = Decimal(value)
    else:
        result = Decimal(str(value))

    if not result.is_finite():
        raise ValueError(f"{name} must be finite")
    return result


def _working_precision(amount: Decimal, rate: Decimal) -> int:
    """Return enough precision to avoid rounding before the final cent."""
    amount_digits = len(amount.as_tuple().digits)
    rate_digits = len(rate.as_tuple().digits)
    rate_exponent = rate.as_tuple().exponent

    # 1 - rate can expose digits all the way down to rate's exponent.
    factor_digits = max(rate_digits, 1 - rate_exponent) if rate_exponent < 0 else 1

    # quantize() needs every integer digit plus the two cent digits.
    integer_digits = max(1, amount.adjusted() + 1) if amount else 1

    return max(28, amount_digits + factor_digits + 2, integer_digits + 3)


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _as_finite_decimal(amount, "amount")
    rate_decimal = _as_finite_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    with localcontext() as context:
        context.prec = _working_precision(amount_decimal, rate_decimal)
        discounted = amount_decimal * (Decimal(1) - rate_decimal)
        try:
            rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)
        except InvalidOperation as exc:
            raise ValueError("discounted amount cannot be represented") from exc

    if rounded == 0:
        return 0.0
    return float(rounded)
