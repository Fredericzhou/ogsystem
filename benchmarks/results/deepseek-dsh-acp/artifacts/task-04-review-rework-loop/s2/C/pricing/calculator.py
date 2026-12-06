from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from numbers import Real

_CENT = Decimal("0.01")
_ONE = Decimal("1")


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    # Booleans are technically integers, so reject them explicitly. Also
    # reject non-numeric values before attempting a decimal conversion.
    if isinstance(amount, bool) or isinstance(rate, bool):
        raise ValueError("amount and rate must be numeric")
    if not isinstance(amount, (Real, Decimal)) or not isinstance(rate, (Real, Decimal)):
        raise ValueError("amount and rate must be numeric")

    try:
        amount_decimal = amount if isinstance(amount, Decimal) else Decimal(str(amount))
        rate_decimal = rate if isinstance(rate, Decimal) else Decimal(str(rate))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError("amount and rate must be finite numbers") from exc

    if not amount_decimal.is_finite() or not rate_decimal.is_finite():
        raise ValueError("amount and rate must be finite numbers")
    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > _ONE:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_decimal * (_ONE - rate_decimal)
    rounded = discounted.quantize(_CENT, rounding=ROUND_HALF_UP)
    return float(rounded)
