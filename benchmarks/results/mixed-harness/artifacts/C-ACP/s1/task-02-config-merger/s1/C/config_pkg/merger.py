import copy
import re
from typing import Any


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
            f"Unsupported list_strategy {list_strategy!r}; "
            "expected 'replace' or 'append'"
        )
    return _merge_dicts(base, override, list_strategy)


def _merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str,
) -> dict[str, Any]:
    result: dict[str, Any] = {key: copy.deepcopy(value) for key, value in base.items()}
    for key, override_value in override.items():
        if key in base:
            result[key] = _merge_value(base[key], override_value, list_strategy)
        else:
            result[key] = copy.deepcopy(override_value)
    return result


def _merge_value(base_value: Any, override_value: Any, list_strategy: str) -> Any:
    if isinstance(base_value, dict) and isinstance(override_value, dict):
        return _merge_dicts(base_value, override_value, list_strategy)
    if isinstance(base_value, list) and isinstance(override_value, list):
        if list_strategy == "append":
            return [
                copy.deepcopy(item) for item in base_value
            ] + [
                copy.deepcopy(item) for item in override_value
            ]
        return copy.deepcopy(override_value)
    return copy.deepcopy(override_value)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    pattern = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(?::([^}]*))?\}")

    def substitute(match: "re.Match[str]") -> str:
        name, default = match.group(1), match.group(2)
        if name in env:
            return env[name]
        if default is not None:
            return default
        raise KeyError(name)

    def resolve(value: Any) -> Any:
        if isinstance(value, str):
            return pattern.sub(substitute, value)
        if isinstance(value, dict):
            return {key: resolve(item) for key, item in value.items()}
        if isinstance(value, list):
            return [resolve(item) for item in value]
        return value

    return resolve(config)
