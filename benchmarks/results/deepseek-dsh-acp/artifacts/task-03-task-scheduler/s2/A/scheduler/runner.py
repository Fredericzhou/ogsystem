from collections.abc import Callable
from typing import Any


def run_with_retries(fn: Callable[[], Any], max_retries: int = 2) -> dict[str, Any]:
    """Invoke fn() with up to max_retries retries on Exception.

    Returns {'status': 'ok', 'result': ..., 'attempts': int}
    or {'status': 'failed', 'error': str, 'attempts': int}.
    """
    attempts = 0
    retries_left = max(0, max_retries)

    while True:
        attempts += 1
        try:
            result = fn()
        except Exception as error:
            if retries_left > 0:
                retries_left -= 1
                continue
            return {"status": "failed", "error": str(error), "attempts": attempts}
        return {"status": "ok", "result": result, "attempts": attempts}
