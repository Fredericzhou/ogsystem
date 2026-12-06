from decimal import Decimal, ROUND_HALF_UP

_CENT = Decimal("0.01")
_ONE = Decimal("1")


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = Decimal(str(amount))
    rate_decimal = Decimal(str(rate))

    if not amount_decimal.is_finite() or not rate_decimal.is_finite():
        raise ValueError("amount and rate must be finite numbers")
    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > _ONE:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_decimal * (_ONE - rate_decimal)
    return float(discounted.quantize(_CENT, rounding=ROUND_HALF_UP))
