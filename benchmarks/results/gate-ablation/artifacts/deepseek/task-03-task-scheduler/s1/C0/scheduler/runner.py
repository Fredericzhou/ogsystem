from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    attempts = 0
    last_exc: Exception | None = None
    for _ in range(1 + max_retries):
        attempts += 1
        try:
            val = fn()
        except Exception as exc:  # noqa: BLE001 - retry on any Exception
            last_exc = exc
            continue
        return {'status': 'ok', 'result': val, 'attempts': attempts}

    # Exhausted retries. If max_retries is negative no attempt was made.
    error = str(last_exc) if last_exc is not None else 'no attempts made'
    return {'status': 'failed', 'error': error, 'attempts': attempts}
