from dataclasses import dataclass


def _validate_non_empty(value: str, field_name: str) -> None:
    """Raise ``ValueError`` when *value* is not a non-empty string."""
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field_name} must be a non-empty string")


def _validate_non_negative(value: float, field_name: str) -> None:
    """Raise ``ValueError`` when *value* is negative."""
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
        _validate_non_empty(self.product_id, "product_id")
        _validate_non_empty(self.name, "name")
        _validate_non_negative(self.unit_price, "unit_price")
