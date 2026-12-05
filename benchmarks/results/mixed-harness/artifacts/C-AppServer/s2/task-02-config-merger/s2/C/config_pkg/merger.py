from typing import Any
from copy import deepcopy


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    if list_strategy not in ("replace", "append"):
        raise ValueError("list_strategy must be 'replace' or 'append'")

    merged = deepcopy(base)
    for key, override_value in override.items():
        if key in base and isinstance(base[key], dict) and isinstance(override_value, dict):
            merged[key] = merge_dicts(base[key], override_value, list_strategy)
        elif (
            key in base
            and isinstance(base[key], list)
            and isinstance(override_value, list)
            and list_strategy == "append"
        ):
            merged[key] = deepcopy(base[key]) + deepcopy(override_value)
        else:
            merged[key] = deepcopy(override_value)
    return merged


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    import re

    placeholder = re.compile(r"\$\{([^}:]+)(?::([^}]*))?\}")

    def resolve(value: Any) -> Any:
        if isinstance(value, dict):
            return {key: resolve(item) for key, item in value.items()}
        if isinstance(value, list):
            return [resolve(item) for item in value]
        if isinstance(value, str):
            def replace(match: re.Match[str]) -> str:
                name, default = match.groups()
                if name in env:
                    return env[name]
                if default is not None:
                    return default
                raise KeyError(name)

            return placeholder.sub(replace, value)
        return value

    return resolve(config)
