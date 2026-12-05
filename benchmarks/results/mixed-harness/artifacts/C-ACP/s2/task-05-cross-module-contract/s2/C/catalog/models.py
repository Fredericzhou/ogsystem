from dataclasses import dataclass


def validate_non_empty(value: str, field_name: str = "value") -> None:
    """Raise ValueError when value is empty."""
    if not value:
        raise ValueError(f"{field_name} must not be empty")


def validate_non_negative(value: float, field_name: str = "value") -> None:
    """Raise ValueError when value is negative."""
    if not value >= 0:
        raise ValueError(f"{field_name} must not be negative")


def validate_product_id(product_id: str) -> None:
    """Raise ValueError when product_id is empty."""
    validate_non_empty(product_id, "product_id")


def validate_name(name: str) -> None:
    """Raise ValueError when name is empty."""
    validate_non_empty(name, "name")


def validate_unit_price(unit_price: float) -> None:
    """Raise ValueError when unit_price is negative."""
    validate_non_negative(unit_price, "unit_price")


# Internal aliases keep the helpers available under the conventional private names.
_validate_non_empty = validate_non_empty
_validate_non_negative = validate_non_negative
_validate_product_id = validate_product_id
_validate_name = validate_name
_validate_unit_price = validate_unit_price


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
