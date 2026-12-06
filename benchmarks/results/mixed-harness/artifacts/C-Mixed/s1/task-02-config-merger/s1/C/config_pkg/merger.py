from copy import deepcopy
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
            f"list_strategy must be 'replace' or 'append', got {list_strategy!r}"
        )

    def _merge(base_value: Any, override_value: Any) -> Any:
        if isinstance(base_value, dict) and isinstance(override_value, dict):
            merged = {key: deepcopy(value) for key, value in base_value.items()}
            for key, value in override_value.items():
                if key in merged:
                    merged[key] = _merge(merged[key], value)
                else:
                    merged[key] = deepcopy(value)
            return merged

        if isinstance(base_value, list) and isinstance(override_value, list):
            if list_strategy == "append":
                return deepcopy(base_value) + deepcopy(override_value)
            return deepcopy(override_value)

        return deepcopy(override_value)

    return _merge(base, override)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    import re

    placeholder = re.compile(r"\$\{([^{}:]+)(?::([^{}]*))?\}")

    def resolve_string(value: str) -> str:
        def replace(match: re.Match[str]) -> str:
            name, default = match.groups()
            if name in env:
                return env[name]
            if default is not None:
                return default
            raise KeyError(name)

        return placeholder.sub(replace, value)

    def resolve(value: Any) -> Any:
        if isinstance(value, str):
            return resolve_string(value)
        if isinstance(value, dict):
            return {key: resolve(item) for key, item in value.items()}
        if isinstance(value, list):
            return [resolve(item) for item in value]
        return value

    return resolve(config)
