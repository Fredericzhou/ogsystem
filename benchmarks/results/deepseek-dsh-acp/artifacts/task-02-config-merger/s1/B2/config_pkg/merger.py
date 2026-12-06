import copy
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
            f"list_strategy must be 'replace' or 'append', got {list_strategy!r}"
        )

    result = copy.deepcopy(base)

    for key, override_value in override.items():
        if key in result:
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
        else:
            result[key] = copy.deepcopy(override_value)

    return result


def resolve_env_vars(config: Any, env: dict[str, str]) -> Any:
    """Recursively resolve ${VAR} and ${VAR:default} in strings inside dicts/lists.

    Raise KeyError if VAR is not in env and no default is provided.
    """
    raise NotImplementedError
