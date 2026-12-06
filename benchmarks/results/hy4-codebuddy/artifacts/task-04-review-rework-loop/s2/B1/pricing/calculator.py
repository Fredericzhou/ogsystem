from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


def _as_decimal(value, name: str) -> Decimal:
    """Convert a numeric input to Decimal without picking up binary float noise."""
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"{name} must be a finite number") from exc
    if not number.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return number


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_dec = _as_decimal(amount, "amount")
    rate_dec = _as_decimal(rate, "rate")

    if amount_dec < 0:
        raise ValueError("amount must be non-negative")
    if rate_dec < 0 or rate_dec > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (Decimal(1) - rate_dec)
    cents = (discounted * 100).to_integral_value(rounding=ROUND_HALF_UP)
    return float(cents / 100)
