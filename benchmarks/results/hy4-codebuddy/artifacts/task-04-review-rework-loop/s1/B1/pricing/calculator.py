from decimal import Decimal, ROUND_HALF_UP, InvalidOperation, localcontext

_CENT = Decimal("0.01")


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    try:
        amount_dec = Decimal(str(amount))
        rate_dec = Decimal(str(rate))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError("amount and rate must be finite numbers") from exc

    if not amount_dec.is_finite() or not rate_dec.is_finite():
        raise ValueError("amount and rate must be finite numbers")
    if amount_dec < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= rate_dec <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    # The default context has only 28 digits of precision, which is too few
    # to quantize a large amount to cents. Widen it to cover the integer
    # dollars plus two cent digits, with headroom for the multiplication.
    with localcontext() as ctx:
        ctx.prec = max(28, amount_dec.adjusted() + 20)
        discounted = amount_dec * (1 - rate_dec)
        rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)
    return float(rounded)
