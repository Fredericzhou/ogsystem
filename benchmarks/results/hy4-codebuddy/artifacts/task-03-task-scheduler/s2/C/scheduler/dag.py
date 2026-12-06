import heapq


def has_cycle(deps: dict[str, list[str]]) -> bool:
    """Return True if dependency graph contains a cycle."""
    state: dict[str, int] = {}

    def dfs(node: str) -> bool:
        state[node] = 1
        for prereq in deps.get(node, []):
            if state.get(prereq, 0) == 1:
                return True
            if state.get(prereq, 0) == 0 and dfs(prereq):
                return True
        state[node] = 2
        return False

    return any(state.get(n, 0) == 0 and dfs(n) for n in deps)


def topo_sort_prioritized(
    deps: dict[str, list[str]],
    priorities: dict[str, int],
) -> list[str]:
    """Return execution order where prerequisites run before dependents.

    Among ready tasks, pick highest priority first, then lexicographically smallest task_id.
    Raise ValueError if a cycle exists.
    """
    # Every id is a node: both explicit keys and ids that only appear as prerequisites.
    nodes: set[str] = set(deps)
    for prereqs in deps.values():
        nodes.update(prereqs)

    # Reverse edges plus in-degree (count of unique prerequisites still pending).
    dependents: dict[str, set[str]] = {n: set() for n in nodes}
    indegree: dict[str, int] = {n: 0 for n in nodes}
    for node, prereqs in deps.items():
        unique = set(prereqs)
        indegree[node] = len(unique)
        for prereq in unique:
            dependents[prereq].add(node)

    # Min-heap ordered by (-priority, task_id): highest priority first, then smallest id.
    def key(node: str) -> tuple[int, str]:
        return (-priorities.get(node, 0), node)

    heap: list[tuple[int, str]] = [key(n) for n in nodes if indegree[n] == 0]
    heapq.heapify(heap)

    result: list[str] = []
    while heap:
        _, node = heapq.heappop(heap)
        result.append(node)
        for dependent in dependents[node]:
            indegree[dependent] -= 1
            if indegree[dependent] == 0:
                heapq.heappush(heap, key(dependent))

    if len(result) != len(nodes):
        raise ValueError("cycle detected in dependency graph")

    return result
