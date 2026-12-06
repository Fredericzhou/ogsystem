import re
from copy import deepcopy
from typing import Any


_PLACEHOLDER = re.compile(r"\$\{([^{}:]+)(?::([^{}]*))?\}")


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    result: dict[str, Any] = {}
    for key, value in base.items():
        result[key] = deepcopy(value)

    for key, value in override.items():
        if key in result:
            existing = result[key]
            if isinstance(existing, dict) and isinstance(value, dict):
                result[key] = merge_dicts(existing, value, list_strategy)
            elif isinstance(existing, list) and isinstance(value, list):
                result[key] = (
                    existing + deepcopy(value)
                    if list_strategy == "append"
                    else deepcopy(value)
                )
            else:
                result[key] = deepcopy(value)
        else:
            result[key] = deepcopy(value)

    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, str):
        def replace(match: re.Match[str]) -> str:
            name, default = match.group(1), match.group(2)
            if name in env:
                return env[name]
            if default is not None:
                return default
            raise KeyError(name)

        return _PLACEHOLDER.sub(replace, config)

    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}

    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]

    return config
