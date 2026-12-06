import re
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
        raise ValueError(f"Unknown list_strategy: {list_strategy!r}")

    result = deepcopy(base)
    for key, value in override.items():
        if key in result:
            existing = result[key]
            if isinstance(existing, dict) and isinstance(value, dict):
                result[key] = merge_dicts(existing, value, list_strategy)
            elif (
                isinstance(existing, list)
                and isinstance(value, list)
                and list_strategy == "append"
            ):
                result[key] = deepcopy(existing) + deepcopy(value)
            else:
                result[key] = deepcopy(value)
        else:
            result[key] = deepcopy(value)
    return result


_VAR_PATTERN = re.compile(r"\$\{([^}]*)\}")


def _resolve_string(value: str, env: dict[str, str]) -> str:
    def substitute(match: re.Match[str]) -> str:
        inner = match.group(1)
        name, sep, default = inner.partition(":")
        if name in env:
            return env[name]
        if sep:
            return default
        raise KeyError(name)

    return _VAR_PATTERN.sub(substitute, value)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}
    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]
    if isinstance(config, tuple):
        return tuple(resolve_env_vars(item, env) for item in config)
    if isinstance(config, str):
        return _resolve_string(config, env)
    return config
