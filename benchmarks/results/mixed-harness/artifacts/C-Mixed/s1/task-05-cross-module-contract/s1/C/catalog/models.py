import math
from dataclasses import dataclass


def validate_product_id(product_id: str) -> None:
    """Reject empty or whitespace-only product identifiers."""
    if not isinstance(product_id, str) or not product_id.strip():
        raise ValueError("product_id must be a non-empty string")


def validate_name(name: str) -> None:
    """Reject empty or whitespace-only product names."""
    if not isinstance(name, str) or not name.strip():
        raise ValueError("name must be a non-empty string")


def validate_unit_price(unit_price: float) -> None:
    """Reject negative, non-numeric, or NaN unit prices."""
    if isinstance(unit_price, bool) or not isinstance(unit_price, (int, float)):
        raise ValueError("unit_price must be a non-negative number")
    if unit_price < 0 or math.isnan(unit_price):
        raise ValueError("unit_price must be non-negative")


@dataclass(frozen=True)
class Product:
    """A product with a non-empty id, name, and non-negative unit price."""

    product_id: str
    name: str
    unit_price: float

    def __post_init__(self) -> None:
        """Reject empty identifiers/names and negative prices."""
        validate_product_id(self.product_id)
        validate_name(self.name)
        validate_unit_price(self.unit_price)
