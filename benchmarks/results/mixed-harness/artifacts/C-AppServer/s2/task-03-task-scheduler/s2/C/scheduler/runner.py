from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    retry_limit = max(0, max_retries)
    attempts = 0
    while attempts <= retry_limit:
        attempts += 1
        try:
            result = fn()
            return {"status": "ok", "result": result, "attempts": attempts}
        except Exception as exc:
            if attempts > retry_limit:
                return {"status": "failed", "error": str(exc), "attempts": attempts}
