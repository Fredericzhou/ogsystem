from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    max_attempts = 1 + max(0, max_retries)
    attempts = 0
    last_error: Exception | None = None

    while attempts < max_attempts:
        attempts += 1
        try:
            val = fn()
        except Exception as exc:  # noqa: BLE001 - retry on any Exception
            last_error = exc
        else:
            return {"status": "ok", "result": val, "attempts": attempts}

    return {"status": "failed", "error": str(last_error), "attempts": attempts}
