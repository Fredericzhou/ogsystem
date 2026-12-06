import copy
import re
from typing import Any

_ENV_VAR_RE = re.compile(r"\$\{([^}:]+)(?::([^}]*))?\}")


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
            f"Unsupported list_strategy: {list_strategy!r} "
            "(expected 'replace' or 'append')"
        )

    merged: dict[str, Any] = {}

    for key, value in base.items():
        merged[key] = copy.deepcopy(value)

    for key, value in override.items():
        if key in merged and isinstance(merged[key], dict) and isinstance(value, dict):
            merged[key] = merge_dicts(merged[key], value, list_strategy)
        elif (
            key in merged
            and list_strategy == "append"
            and isinstance(merged[key], list)
            and isinstance(value, list)
        ):
            merged[key] = copy.deepcopy(merged[key]) + copy.deepcopy(value)
        else:
            merged[key] = copy.deepcopy(value)

    return merged


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """

    def resolve_string(value: str) -> str:
        def replace(match: re.Match[str]) -> str:
            name = match.group(1)
            default = match.group(2)
            if name in env:
                return env[name]
            if default is not None:
                return default
            raise KeyError(name)

        return _ENV_VAR_RE.sub(replace, value)

    if isinstance(config, str):
        return resolve_string(config)
    if isinstance(config, dict):
        return {
            key: resolve_env_vars(value, env)
            for key, value in config.items()
        }
    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]
    if isinstance(config, tuple):
        return tuple(resolve_env_vars(item, env) for item in config)
    return config
