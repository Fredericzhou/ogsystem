from dataclasses import dataclass


def validate_product_id(product_id: str) -> None:
    """Raise ``ValueError`` unless *product_id* is a non-empty string."""
    if not isinstance(product_id, str) or not product_id.strip():
        raise ValueError("product_id must be a non-empty string")


def validate_name(name: str) -> None:
    """Raise ``ValueError`` unless *name* is a non-empty string."""
    if not isinstance(name, str) or not name.strip():
        raise ValueError("name must be a non-empty string")


def validate_unit_price(unit_price: float) -> None:
    """Raise ``ValueError`` unless *unit_price* is non-negative."""
    if unit_price < 0:
        raise ValueError("unit_price must be non-negative")


# Private aliases keep the helpers available under their conventional names.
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
