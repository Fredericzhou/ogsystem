from decimal import Decimal, InvalidOperation, ROUND_HALF_UP


_CENT = Decimal("0.01")


def _as_decimal(value: float, name: str) -> Decimal:
    """Convert a numeric input to Decimal without inheriting float noise."""
    try:
        result = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise ValueError(f"{name} must be a finite number") from exc

    if not result.is_finite():
        raise ValueError(f"{name} must be a finite number")
    return result


def _round_to_cents(value: Decimal) -> Decimal:
    return value.quantize(_CENT, rounding=ROUND_HALF_UP)


def apply_discount(amount: float, rate: float) -> float:
    """Return amount after a percentage discount, rounded to cents.

    amount must be non-negative and rate must be between 0 and 1 inclusive.
    Raise ValueError for invalid inputs. Rounding is decimal half-up.
    """
    amount_decimal = _as_decimal(amount, "amount")
    rate_decimal = _as_decimal(rate, "rate")

    if amount_decimal < 0:
        raise ValueError("amount must be non-negative")
    if rate_decimal < 0 or rate_decimal > 1:
        raise ValueError("rate must be between 0 and 1 inclusive")

    discounted = amount_decimal * (Decimal("1") - rate_decimal)
    return float(_round_to_cents(discounted))
