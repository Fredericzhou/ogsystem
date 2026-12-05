import math
from decimal import Decimal, DecimalException, ROUND_HALF_UP


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Use the decimal text form so values such as 1.005 retain their intended
    # decimal meaning instead of their binary floating point approximation.
    try:
        if isinstance(amount, bool) or not isinstance(amount, (int, float, Decimal)):
            raise ValueError("amount must be a finite number")
        if isinstance(rate, bool) or not isinstance(rate, (int, float, Decimal)):
            raise ValueError("rate must be a finite number")

        decimal_amount = Decimal(str(amount))
        decimal_rate = Decimal(str(rate))
        if not decimal_amount.is_finite() or decimal_amount < 0:
            raise ValueError("amount must be finite and non-negative")
        if not decimal_rate.is_finite() or not Decimal(0) <= decimal_rate <= Decimal(1):
            raise ValueError("rate must be finite and between 0 and 1")

        discounted = (decimal_amount * (Decimal(1) - decimal_rate)).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
        result = float(discounted)
        if not math.isfinite(result):
            raise ValueError("discounted amount is too large")
        return result
    except (DecimalException, OverflowError) as exc:
        raise ValueError("invalid amount or rate") from exc
