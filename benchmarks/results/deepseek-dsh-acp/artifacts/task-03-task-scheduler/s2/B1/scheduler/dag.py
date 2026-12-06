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
    # Include tasks that only appear as prerequisites, treating them as having
    # no prerequisites of their own.
    all_tasks = set(deps)
    for prereqs in deps.values():
        all_tasks.update(prereqs)

    indegree = {task: 0 for task in all_tasks}
    dependents: dict[str, list[str]] = {task: [] for task in all_tasks}

    for task, prereqs in deps.items():
        for prereq in set(prereqs):
            indegree[task] += 1
            dependents[prereq].append(task)

    ready = [
        (-priorities.get(task, 0), task)
        for task in all_tasks
        if indegree[task] == 0
    ]
    heapq.heapify(ready)

    order: list[str] = []
    while ready:
        _, task = heapq.heappop(ready)
        order.append(task)
        for dependent in dependents[task]:
            indegree[dependent] -= 1
            if indegree[dependent] == 0:
                heapq.heappush(
                    ready, (-priorities.get(dependent, 0), dependent)
                )

    if len(order) != len(all_tasks):
        raise ValueError("dependency graph contains a cycle")

    return order
