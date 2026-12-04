import copy
from typing import Any


def _clone(value: Any) -> Any:
    """Return a deep copy so merged results never share mutable state with inputs."""
    if isinstance(value, dict):
        return {key: _clone(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_clone(item) for item in value]
    return copy.deepcopy(value)


def _merge(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str,
) -> dict[str, Any]:
    result = _clone(base)
    for key, override_value in override.items():
        base_value = result.get(key, _MISSING)
        if isinstance(base_value, dict) and isinstance(override_value, dict):
            result[key] = _merge(base_value, override_value, list_strategy)
        elif isinstance(base_value, list) and isinstance(override_value, list):
            if list_strategy == "replace":
                result[key] = _clone(override_value)
            else:  # "append"
                result[key] = _clone(base_value) + _clone(override_value)
        else:
            result[key] = _clone(override_value)
    return result


_MISSING = object()


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    if list_strategy not in ("replace", "append"):
        raise ValueError(
            "list_strategy must be either 'replace' or 'append', "
            f"got {list_strategy!r}"
        )
    return _merge(base, override, list_strategy)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    raise NotImplementedError
