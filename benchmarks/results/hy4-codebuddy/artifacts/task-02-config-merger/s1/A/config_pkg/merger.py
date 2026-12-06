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
    if list_strategy not in ("replace", "append"):
        raise ValueError(f"Unknown list_strategy: {list_strategy!r}")

    result = deepcopy(base)
    for key, new_value in override.items():
        old_value = result.get(key)
        if isinstance(old_value, dict) and isinstance(new_value, dict):
            result[key] = merge_dicts(old_value, new_value, list_strategy)
        elif (
            list_strategy == "append"
            and isinstance(old_value, list)
            and isinstance(new_value, list)
        ):
            result[key] = old_value + deepcopy(new_value)
        else:
            result[key] = deepcopy(new_value)
    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}
    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]
    if isinstance(config, str):

        def replace(match: re.Match[str]) -> str:
            name, default = match.groups()
            if name in env:
                return str(env[name])
            if default is not None:
                return default
            raise KeyError(name)

        return _PLACEHOLDER.sub(replace, config)
    return config
