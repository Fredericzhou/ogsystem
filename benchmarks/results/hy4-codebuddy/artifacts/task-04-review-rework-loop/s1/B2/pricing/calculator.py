from decimal import Decimal, ROUND_HALF_UP


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Convert via str so float artifacts (e.g. 2.675 -> 2.6749999...) do not
    # leak into the cent calculation.
    amount_dec = Decimal(str(amount))
    rate_dec = Decimal(str(rate))

    if not amount_dec.is_finite() or amount_dec < 0:
        raise ValueError("amount must be a non-negative finite number")
    if not rate_dec.is_finite() or not (Decimal(0) <= rate_dec <= Decimal(1)):
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (Decimal(1) - rate_dec)
    return float(discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
