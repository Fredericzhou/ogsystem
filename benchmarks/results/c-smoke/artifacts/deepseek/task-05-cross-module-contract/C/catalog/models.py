import math
from dataclasses import dataclass


def _validate_non_empty_string(value: str, field_name: str) -> None:
    """Raise ValueError when value is not a non-empty string."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field_name} must be a non-empty string")


def _validate_non_negative_price(value: float) -> None:
    """Raise ValueError when value is not a non-negative number."""
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        raise TypeError("unit_price must be a number")
    if math.isnan(value) or value < 0:
        raise ValueError("unit_price must be non-negative")


@dataclass(frozen=True)
class Product:
    """A product with a non-empty id, name, and non-negative unit price."""

    product_id: str
    name: str
    unit_price: float

    def __post_init__(self) -> None:
        """Reject empty identifiers/names and negative prices."""
        _validate_non_empty_string(self.product_id, "product_id")
        _validate_non_empty_string(self.name, "name")
        _validate_non_negative_price(self.unit_price)
