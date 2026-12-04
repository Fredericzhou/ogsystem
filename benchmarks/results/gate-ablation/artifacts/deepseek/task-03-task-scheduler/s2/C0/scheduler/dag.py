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
    # Include every task mentioned in deps, including prerequisites that are
    # not themselves keys of deps.
    graph: dict[str, list[str]] = {task: list(prereqs) for task, prereqs in deps.items()}
    for prereqs in deps.values():
        for prereq in prereqs:
            graph.setdefault(prereq, [])

    in_degree = {task: len(prereqs) for task, prereqs in graph.items()}
    dependents: dict[str, list[str]] = {task: [] for task in graph}
    for task, prereqs in graph.items():
        for prereq in prereqs:
            dependents[prereq].append(task)

    ready = [
        (-priorities.get(task, 0), task)
        for task, degree in in_degree.items()
        if degree == 0
    ]
    heapq.heapify(ready)

    result: list[str] = []
    while ready:
        _, task = heapq.heappop(ready)
        result.append(task)
        for dependent in dependents[task]:
            in_degree[dependent] -= 1
            if in_degree[dependent] == 0:
                heapq.heappush(
                    ready,
                    (-priorities.get(dependent, 0), dependent),
                )

    if len(result) != len(graph):
        raise ValueError("dependency graph contains a cycle")

    return result
