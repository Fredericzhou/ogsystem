from decimal import Decimal, ROUND_HALF_UP, localcontext

_CENT = Decimal("0.01")


def _as_decimal(value: object, name: str) -> Decimal:
    """Convert a numeric argument to an exact Decimal, rejecting invalid values."""
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError(f"{name} must be a number")
    number = Decimal(str(value))
    if not number.is_finite():
        raise ValueError(f"{name} must be finite")
    return number


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    principal = _as_decimal(amount, "amount")
    discount = _as_decimal(rate, "rate")

    if principal < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= discount <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # The default 28-digit precision cannot always hold the exact product or
    # quantize large amounts to cents. Size the local context to cover every
    # digit that can affect the half-up rounding decision.
    p, d = principal.as_tuple(), discount.as_tuple()
    with localcontext() as ctx:
        ctx.prec = (
            len(p.digits)
            + abs(p.exponent)
            + len(d.digits)
            + abs(d.exponent)
            + 10
        )
        result = (principal * (Decimal(1) - discount)).quantize(
            _CENT, rounding=ROUND_HALF_UP
        )

    # -0.0 passes the non-negative check; normalize its discount to +0.0.
    if result.is_zero():
        result = abs(result)
    return float(result)
