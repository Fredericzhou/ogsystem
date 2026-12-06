import re
from copy import deepcopy
from typing import Any

_PLACEHOLDER = re.compile(r"\$\{([^{}]+)\}")


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    result = deepcopy(base)
    for key, override_value in override.items():
        if key not in result:
            result[key] = deepcopy(override_value)
            continue

        base_value = result[key]
        if isinstance(base_value, dict) and isinstance(override_value, dict):
            result[key] = merge_dicts(base_value, override_value, list_strategy)
        elif isinstance(base_value, list) and isinstance(override_value, list):
            result[key] = (
                base_value + deepcopy(override_value)
                if list_strategy == "append"
                else deepcopy(override_value)
            )
        else:
            result[key] = deepcopy(override_value)

    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, str):
        def replace(match: re.Match[str]) -> str:
            name, separator, default = match.group(1).partition(":")
            if name in env:
                return env[name]
            if separator:
                return default
            raise KeyError(name)

        return _PLACEHOLDER.sub(replace, config)

    if isinstance(config, dict):
        return {key: resolve_env_vars(item, env) for key, item in config.items()}

    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]

    return config
