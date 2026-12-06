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
    nodes: set[str] = set(deps)
    for prereqs in deps.values():
        nodes.update(prereqs)

    # Deduplicate edges so repeated prerequisites are not counted twice.
    edges: set[tuple[str, str]] = {
        (prereq, node)
        for node, prereqs in deps.items()
        for prereq in prereqs
    }

    indegree: dict[str, int] = dict.fromkeys(nodes, 0)
    dependents: dict[str, list[str]] = {node: [] for node in nodes}
    for prereq, node in edges:
        indegree[node] += 1
        dependents[prereq].append(node)

    # Min-heap of (-priority, task_id): highest priority first, then smallest id.
    heap: list[tuple[int, str]] = [
        (-priorities.get(node, 0), node) for node in nodes if indegree[node] == 0
    ]
    heapq.heapify(heap)

    order: list[str] = []
    while heap:
        _, node = heapq.heappop(heap)
        order.append(node)
        for dependent in dependents[node]:
            indegree[dependent] -= 1
            if indegree[dependent] == 0:
                heapq.heappush(heap, (-priorities.get(dependent, 0), dependent))

    if len(order) != len(nodes):
        raise ValueError("dependency graph contains a cycle")

    return order
