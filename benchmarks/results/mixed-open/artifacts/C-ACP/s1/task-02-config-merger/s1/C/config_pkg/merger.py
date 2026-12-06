import copy
import re
from typing import Any


def _deep_merge(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str,
) -> dict[str, Any]:
    result = copy.deepcopy(base)
    for key, override_value in override.items():
        if key in result:
            base_value = result[key]
            if isinstance(base_value, dict) and isinstance(override_value, dict):
                result[key] = _deep_merge(base_value, override_value, list_strategy)
            elif isinstance(base_value, list) and isinstance(override_value, list):
                if list_strategy == "append":
                    result[key] = copy.deepcopy(base_value) + copy.deepcopy(
                        override_value
                    )
                else:
                    result[key] = copy.deepcopy(override_value)
            else:
                result[key] = copy.deepcopy(override_value)
        else:
            result[key] = copy.deepcopy(override_value)
    return result


def merge_dicts(
    base: dict[str, Any],
    override: dict[str, Any],
    list_strategy: str = "replace",
) -> dict[str, Any]:
    """Deep merge override into base without mutating inputs.

    list_strategy: 'replace' overwrites lists; 'append' concatenates base + override lists.
    """
    if list_strategy not in ("replace", "append"):
        raise ValueError(f"unknown list_strategy: {list_strategy!r}")
    return _deep_merge(base, override, list_strategy)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    pattern = re.compile(r"\$\{([^}]*)\}")

    def resolve_string(value: str) -> str:
        def replace(match: re.Match[str]) -> str:
            expression = match.group(1)
            name, separator, default = expression.partition(":")
            if name in env:
                return str(env[name])
            if separator:
                return default
            raise KeyError(name)

        return pattern.sub(replace, value)

    if isinstance(config, str):
        return resolve_string(config)
    if isinstance(config, dict):
        return {key: resolve_env_vars(value, env) for key, value in config.items()}
    if isinstance(config, list):
        return [resolve_env_vars(value, env) for value in config]
    return config
