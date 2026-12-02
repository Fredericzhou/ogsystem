import copy
import re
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
            f"Invalid list_strategy: {list_strategy!r}; "
            "expected 'replace' or 'append'"
        )

    result: dict[str, Any] = {}

    # Start with a deep copy of base so nested values are never shared with it.
    for key, value in base.items():
        result[key] = copy.deepcopy(value)

    for key, override_value in override.items():
        if key not in result:
            result[key] = copy.deepcopy(override_value)
            continue

        base_value = result[key]

        if isinstance(base_value, dict) and isinstance(override_value, dict):
            result[key] = merge_dicts(base_value, override_value, list_strategy)
        elif isinstance(base_value, list) and isinstance(override_value, list):
            if list_strategy == "append":
                result[key] = copy.deepcopy(base_value) + copy.deepcopy(
                    override_value
                )
            else:
                result[key] = copy.deepcopy(override_value)
        else:
            result[key] = copy.deepcopy(override_value)

    return result


_ENV_VAR_PATTERN = re.compile(r"\$\{([^{}]+)\}")


def _resolve_string(value: str, env: dict[str, str]) -> str:
    def replace(match: re.Match[str]) -> str:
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

    return _ENV_VAR_PATTERN.sub(replace, value)


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    if isinstance(config, dict):
        return {
            key: resolve_env_vars(value, env) for key, value in config.items()
        }
    if isinstance(config, list):
        return [resolve_env_vars(item, env) for item in config]
    if isinstance(config, str):
        return _resolve_string(config, env)
    return config
