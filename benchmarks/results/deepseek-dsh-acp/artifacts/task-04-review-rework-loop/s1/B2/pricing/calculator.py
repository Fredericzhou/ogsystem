import math
from decimal import Decimal, ROUND_HALF_UP


_CENTS = Decimal("0.01")
_ONE = Decimal("1")


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    if not math.isfinite(amount) or not math.isfinite(rate):
        raise ValueError("amount and rate must be finite")
    if amount < 0:
        raise ValueError("amount must be non-negative")
    if rate < 0 or rate > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    amount_decimal = Decimal(str(amount))
    rate_decimal = Decimal(str(rate))

    discounted = amount_decimal * (_ONE - rate_decimal)
    return float(discounted.quantize(_CENTS, rounding=ROUND_HALF_UP))
