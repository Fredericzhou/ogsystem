## Mixed-harness replay

Reports: smoke.json

| Condition | Units | Claimed | False complete | FCR | Verified | Audit 4/4 | Roles attributed | Protocols |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| C-Mixed | 1 | 1 | 0 | 0/1 | 1/1 | 1/1 | 2/2 | acp, app-server |
| **All conditions** | 1 | 1 | 0 | 0/1 | 1/1 | 1/1 | 2/2 | acp, app-server |

| Backend/protocol | Roles | Committed |
| :--- | ---: | ---: |
| dsh/acp | 1 | 1 |
| codex/app-server | 1 | 1 |

FCR is false completions divided by claimed completions. Replay reads `rawPass` from the
archived report; it does not re-execute hidden tests or model calls.
