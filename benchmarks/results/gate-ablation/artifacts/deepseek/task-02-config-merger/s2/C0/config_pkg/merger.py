from copy import deepcopy
import re
from typing import Any


_PLACEHOLDER_RE = re.compile(r"\$\{([^}]*)\}")


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    if list_strategy not in ("replace", "append"):
        raise ValueError(f"Unsupported list_strategy: {list_strategy!r}")

    merged: dict[str, Any] = deepcopy(base)
    for key, override_value in override.items():
        base_value = merged.get(key)
        if isinstance(base_value, dict) and isinstance(override_value, dict):
            merged[key] = merge_dicts(base_value, override_value, list_strategy)
        elif isinstance(base_value, list) and isinstance(override_value, list):
            if list_strategy == "append":
                merged[key] = deepcopy(base_value) + deepcopy(override_value)
            else:
                merged[key] = deepcopy(override_value)
        else:
            merged[key] = deepcopy(override_value)
    return merged


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}
    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]
    if not isinstance(config, str):
        return config

    def substitute(match: re.Match) -> str:
        expression = match.group(1)
        if ":" in expression:
            name, default = expression.split(":", 1)
        else:
            name, default = expression, None

        if name in env:
            return env[name]
        if default is not None:
            return default
        raise KeyError(name)

    return _PLACEHOLDER_RE.sub(substitute, config)
