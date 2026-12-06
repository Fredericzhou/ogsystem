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
    result = deepcopy(base)
    for key, value in override.items():
        if key in result:
            existing = result[key]
            if isinstance(existing, dict) and isinstance(value, dict):
                result[key] = merge_dicts(existing, value, list_strategy)
            elif isinstance(existing, list) and isinstance(value, list):
                if list_strategy == "append":
                    result[key] = existing + deepcopy(value)
                else:
                    result[key] = deepcopy(value)
            else:
                result[key] = deepcopy(value)
        else:
            result[key] = deepcopy(value)
    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    raise NotImplementedError
