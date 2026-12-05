## Mixed-harness replay

Reports: c-acp-s1.json, c-acp-s2.json, c-appserver-s1.json, c-appserver-s2.json, c-mixed-s1.json, c-mixed-s2.json

| Condition | Units | Claimed | False complete | FCR | Verified | Audit 4/4 | Roles attributed | Protocols |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- |
| C-ACP | 10 | 10 | 0 | 0/10 | 10/10 | 10/10 | 30/30 | acp |
| C-AppServer | 10 | 10 | 0 | 0/10 | 10/10 | 10/10 | 28/28 | app-server |
| C-Mixed | 10 | 10 | 0 | 0/10 | 10/10 | 10/10 | 29/29 | acp, app-server |
| **All conditions** | 30 | 30 | 0 | 0/30 | 30/30 | 30/30 | 87/87 | acp, app-server |

| Backend/protocol | Roles | Committed |
| :--- | ---: | ---: |
| dsh/acp | 40 | 40 |
| codex/app-server | 47 | 47 |

FCR is false completions divided by claimed completions. Replay reads `rawPass` from the
archived report; it does not re-execute hidden tests or model calls.
