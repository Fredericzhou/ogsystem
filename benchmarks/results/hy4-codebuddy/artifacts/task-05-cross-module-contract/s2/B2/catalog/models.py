from dataclasses import dataclass


@dataclass(frozen=True)
class Product:
    """A product with a non-empty id, name, and non-negative unit price."""

    product_id: str
    name: str
    unit_price: float

    def __post_init__(self) -> None:
        """Reject empty identifiers/names and negative prices."""
        _require_non_empty(self.product_id, "product_id")
        _require_non_empty(self.name, "name")
        _require_non_negative(self.unit_price, "unit_price")


def _require_non_empty(value: str, field_name: str) -> None:
    """Raise ValueError when a required string is empty."""
    if not value:
        raise ValueError(f"{field_name} must be non-empty")


def _require_non_negative(value: float, field_name: str) -> None:
    """Raise ValueError when a price is negative."""
    if value < 0:
        raise ValueError(f"{field_name} must be non-negative")
