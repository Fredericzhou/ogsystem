from dataclasses import dataclass


def _reject_empty(value: str, field_name: str) -> None:
    """Raise ValueError when a required string field is empty."""
    if not value or not value.strip():
        raise ValueError(f"{field_name} must be a non-empty string")


def _reject_negative(value: float, field_name: str) -> None:
    """Raise ValueError when a numeric field is negative."""
    if value < 0:
        raise ValueError(f"{field_name} must be non-negative")


@dataclass(frozen=True)
class Product:
    """A product with a non-empty id, name, and non-negative unit price."""

    product_id: str
    name: str
    unit_price: float

    def __post_init__(self) -> None:
        """Reject empty identifiers/names and negative prices."""
        _reject_empty(self.product_id, "product_id")
        _reject_empty(self.name, "name")
        _reject_negative(self.unit_price, "unit_price")
