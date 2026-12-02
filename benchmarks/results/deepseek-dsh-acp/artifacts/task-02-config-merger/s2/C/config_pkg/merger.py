import copy
import re
from typing import Any

_ENV_VAR_PATTERN = re.compile(r"\$\{([^}:]+)(?::([^}]*))?\}")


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

    result: dict[str, Any] = copy.deepcopy(base)

    for key, override_value in override.items():
        base_value = result.get(key)

        if isinstance(base_value, dict) and isinstance(override_value, dict):
            result[key] = merge_dicts(base_value, override_value, list_strategy)
        elif isinstance(base_value, list) and isinstance(override_value, list):
            if list_strategy == "append":
                result[key] = copy.deepcopy(base_value) + copy.deepcopy(override_value)
            else:
                result[key] = copy.deepcopy(override_value)
        else:
            result[key] = copy.deepcopy(override_value)

    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    def _resolve(value: str) -> str:
        def _replace(match: re.Match[str]) -> str:
            var_name, default = match.group(1), match.group(2)
            if var_name in env:
                return env[var_name]
            if default is not None:
                return default
            raise KeyError(var_name)

        return _ENV_VAR_PATTERN.sub(_replace, value)

    if isinstance(config, str):
        return _resolve(config)
    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}
    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]
    if isinstance(config, tuple):
        return tuple(resolve_env_vars(item, env) for item in config)
    return config
