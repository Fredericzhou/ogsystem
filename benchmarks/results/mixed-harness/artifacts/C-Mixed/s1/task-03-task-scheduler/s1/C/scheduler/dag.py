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
    # Collect every task, including prerequisites that are not explicit keys.
    tasks: set[str] = set(deps)
    for prereqs in deps.values():
        tasks.update(prereqs)

    # Build the graph, ignoring duplicate prerequisite entries.
    successors: dict[str, list[str]] = {task: [] for task in tasks}
    indegree: dict[str, int] = {task: 0 for task in tasks}
    for task, prereqs in deps.items():
        for prereq in dict.fromkeys(prereqs):
            successors[prereq].append(task)
            indegree[task] += 1

    ready: list[tuple[int, str]] = [
        (-priorities.get(task, 0), task)
        for task, degree in indegree.items()
        if degree == 0
    ]
    heapq.heapify(ready)

    result: list[str] = []
    while ready:
        _, task = heapq.heappop(ready)
        result.append(task)
        for successor in successors[task]:
            indegree[successor] -= 1
            if indegree[successor] == 0:
                heapq.heappush(ready, (-priorities.get(successor, 0), successor))

    if len(result) != len(tasks):
        raise ValueError("dependency graph contains a cycle")

    return result
