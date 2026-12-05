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
            f"Unsupported list_strategy: {list_strategy!r}; "
            "expected 'replace' or 'append'"
        )

    def _merge(left: dict[str, Any], right: dict[str, Any]) -> dict[str, Any]:
        merged: dict[str, Any] = copy.deepcopy(left)
        for key, override_value in right.items():
            if key in merged and isinstance(merged[key], dict) and isinstance(
                override_value, dict
            ):
                merged[key] = _merge(merged[key], override_value)
            elif (
                key in merged
                and isinstance(merged[key], list)
                and isinstance(override_value, list)
                and list_strategy == "append"
            ):
                merged[key] = copy.deepcopy(merged[key]) + copy.deepcopy(
                    override_value
                )
            else:
                merged[key] = copy.deepcopy(override_value)
        return merged

    return _merge(base, override)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    placeholder = re.compile(r"\$\{([^}:]+)(?::([^}]*))?\}")

    def resolve(value: Any) -> Any:
        if isinstance(value, str):
            def replace(match: re.Match[str]) -> str:
                name, default = match.groups()
                if name in env:
                    return env[name]
                if default is not None:
                    return default
                raise KeyError(name)

            return placeholder.sub(replace, value)
        if isinstance(value, dict):
            return {key: resolve(item) for key, item in value.items()}
        if isinstance(value, list):
            return [resolve(item) for item in value]
        return value

    return resolve(config)
