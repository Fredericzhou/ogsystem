import math
from decimal import Decimal, ROUND_HALF_UP


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    if not isinstance(amount, (int, float)) or not isinstance(rate, (int, float)):
        raise ValueError("amount and rate must be numbers")
    if not math.isfinite(amount) or not math.isfinite(rate):
        raise ValueError("amount and rate must be finite")
    if amount < 0:
        raise ValueError("amount must be non-negative")
    if not 0 <= rate <= 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = Decimal(str(amount)) * (Decimal("1") - Decimal(str(rate)))
    return float(discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
