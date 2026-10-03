---
name: minecraft-bedrock
description: Use for any Minecraft Bedrock behavior/resource pack, Script API, Molang, animation controller, geometry, entity component, raycast, generation, or Wither Storm task.
---

# Decayed Reality Bedrock reference entry point

The canonical, detailed skill and references live at:
D:\mydocs-server\Add-on_Making\.agents\skills\minecraft-bedrock\SKILL.md

Read that skill and only the necessary documents under its references/ directory before implementing Bedrock changes. This project uses @minecraft/server 2.8.0 and @minecraft/server-ui 2.1.0. Official Microsoft Learn Creator documentation plus installed module typings take priority over unverified, scraped or beta community examples.

Reference roots:
- D:\mydocs-server\Add-on_Making\ADD-ON DOCUMENTATION
- D:\mydocs-server\Add-on_Making\ADDON_EXAMPLES
- Search the actual example sources first using `node --experimental-strip-types D:/mydocs-server/Add-on_Making/tooling/find-examples.ts search <topic> [terms] --limit 8`, then inspect the returned files and manifests.
- D:\mydocs-server\Add-on_Making\DECAYED REALITY V2.5 ARCHITECTURE DOCS\docs
- D:\mydocs-server\Add-on_Making\add-on test\scripts

Always explain the existing implementation and assumptions first. Validate Script API types, generated assets, properties, Molang, resource aliases, geometry bones and focused tests. Report native Minecraft verification separately.