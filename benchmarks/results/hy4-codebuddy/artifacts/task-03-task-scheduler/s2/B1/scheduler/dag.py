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
    # Include tasks that appear only as prerequisites, so they are ordered too.
    nodes: set[str] = set(deps)
    for prereqs in deps.values():
        nodes.update(prereqs)

    # Count each distinct prerequisite once (tolerate duplicate edges).
    indegree: dict[str, int] = {node: 0 for node in nodes}
    dependents: dict[str, list[str]] = {node: [] for node in nodes}
    for node, prereqs in deps.items():
        for prereq in set(prereqs):
            indegree[node] += 1
            dependents[prereq].append(node)

    # (-priority, task_id): highest priority first, then smallest id on ties.
    ready = [
        (-priorities.get(node, 0), node)
        for node in nodes
        if indegree[node] == 0
    ]
    heapq.heapify(ready)

    order: list[str] = []
    while ready:
        _, node = heapq.heappop(ready)
        order.append(node)
        for dependent in dependents[node]:
            indegree[dependent] -= 1
            if indegree[dependent] == 0:
                heapq.heappush(
                    ready, (-priorities.get(dependent, 0), dependent)
                )

    if len(order) != len(nodes):
        raise ValueError("dependency graph contains a cycle")

    return order
