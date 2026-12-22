# macmain CodeBuddy capability discovery

- Worktree: `teamsite-plan-macmain`
- Backend: `codebuddy`
- Model: `hy4flash-free`
- Command: `node --input-type=module -e "import { defaultBackendRegistry } from './dist/runtime/model-backend-registry.js'; const adapter=defaultBackendRegistry.getAdapter('codebuddy'); const result=await adapter.discoverNativeTools({modelId:'hy4flash-free',workdir:process.cwd(),timeoutMs:120000}); console.log(JSON.stringify(result));"`

Live result:

```json
{"verifiedTools":["webfetch","websearch"],"resources":{"filesystem":true,"process":true,"network":true},"detail":"CodeBuddy ACP observed webfetch, websearch in a live hy4flash-free session."}
```

This confirms adapter capability discovery and tool observation. It is not a complete E2E-1 sandbox task run: no query/source URL/run evidence was generated in this check.
