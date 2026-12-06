import re
from copy import deepcopy
from typing import Any


_PLACEHOLDER_RE = re.compile(r"\$\{([^:}]+)(?::([^}]*))?\}")


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    result: dict[str, Any] = deepcopy(base)
    for key, override_value in override.items():
        if key not in result:
            result[key] = deepcopy(override_value)
            continue

        base_value = result[key]
        if isinstance(base_value, dict) and isinstance(override_value, dict):
            result[key] = merge_dicts(base_value, override_value, list_strategy)
        elif isinstance(base_value, list) and isinstance(override_value, list):
            if list_strategy == "append":
                result[key] = base_value + deepcopy(override_value)
            elif list_strategy == "replace":
                result[key] = deepcopy(override_value)
            else:
                raise ValueError(f"Unknown list_strategy: {list_strategy!r}")
        else:
            result[key] = deepcopy(override_value)
    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, str):
        def replace(match: re.Match[str]) -> str:
            var = match.group(1)
            default = match.group(2)
            if var in env:
                return env[var]
            if default is not None:
                return default
            raise KeyError(var)

        return _PLACEHOLDER_RE.sub(replace, config)

    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}

    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]

    return config
