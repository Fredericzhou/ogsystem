from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    try:
        # str() preserves the decimal value the caller wrote (e.g. 19.99),
        # avoiding binary float artifacts such as 19.989999999999998.
        amount_dec = Decimal(str(amount))
        rate_dec = Decimal(str(rate))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError("amount and rate must be finite numbers") from exc

    if not amount_dec.is_finite() or not rate_dec.is_finite():
        raise ValueError("amount and rate must be finite numbers")
    if amount_dec < 0:
        raise ValueError("amount must be non-negative")
    if not Decimal(0) <= rate_dec <= Decimal(1):
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_dec * (Decimal(1) - rate_dec)
    return float(discounted.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))
