# Decayed Reality v2.5: Agent instructions

Project source: this repository (TypeScript, @minecraft/server 2.8.0 and @minecraft/server-ui 2.1.0).
Default shared Bedrock knowledge, test sources and documentation: D:\mydocs-server\Add-on_Making.

## First steps
- Before touching code, explain existing behavior, assumed input/environment and silently unhandled cases.
- Inspect only the files needed for the milestone; do not reread the entire repository.
- Read D:\mydocs-server\Add-on_Making\.agents\skills\minecraft-bedrock\SKILL.md and its relevant reference pages for Bedrock changes. The local project skill is an entry point to the same reference.
- For Minecraft API, Molang, BP/RP or components, use official Minecraft Creator documentation via Microsoft Learn MCP when available and verify the chosen API against installed 2.8.0 typings. Never invent symbols, component names or queries.
- Search actual vanilla and advanced add-on source examples with `node --experimental-strip-types D:/mydocs-server/Add-on_Making/tooling/find-examples.ts search <topic> [terms] --limit 8`. Inspect exact returned files and manifests; third-party examples may use incompatible API versions. Avoid scanning all 40,000 files for each task.
- The canonical npm task command definitions are in D:\mydocs-server\Add-on_Making\tooling\tasks.json; repository package.json retains only npm metadata and stable npm run entry points. Run them from this repository root.

## Canonical external library
- Tests: D:\mydocs-server\Add-on_Making\add-on test\scripts
- Architecture documents: D:\mydocs-server\Add-on_Making\DECAYED REALITY V2.5 ARCHITECTURE DOCS\docs
- Milestone/diagnostic reports: D:\mydocs-server\Add-on_Making\docs
- Scraped offline API documentation: D:\mydocs-server\Add-on_Making\ADD-ON DOCUMENTATION
- Vanilla and third-party references: D:\mydocs-server\Add-on_Making\ADDON_EXAMPLES

## Coding and validation
- Keep code modular and TypeScript-based; preserve adjacent conventions and avoid unrelated edits.
- Use existing animation generators and source fixtures rather than editing generated RP files alone.
- Verify bone names, animation ownership, exact Molang syntax and the Dragon property budget.
- Run test scripts through npm from this repository's cwd. The external harness uses relative repository paths and junctions back to src and node_modules.
- For in-game Minecraft for Windows testing, consult D:\mydocs-server\Add-on_Making\live-tests\README.md. Confirm a disposable world before any input; the controller can capture real Minecraft screenshots and Bedrock Content Logs. Do not present screenshot creation as proof that an animation or behavior passed.
- Run relevant focused tests, typecheck, validators and build. Do not modify tests to produce green results.
- State explicitly when a test is unavailable or fails. Offline tests cannot establish native Minecraft playback or Content Log correctness.
- Never add dependencies, commit, push or open a PR without user approval.