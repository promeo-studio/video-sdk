# @prompthon/promeo-contracts

Platform-safe TypeScript types and runtime validation for schemas 1 and 2. [Scene sheets and portable files](../../SCENES.md). Exports graph creation, hierarchy traversal, scene overlap clocks, pinned asset discovery, Airdrie collaboration diffs, draft overlays, SRT-compatible cue types and validated keyframe maps. No React, identity, database, filesystem or network dependency.

```ts
import {parseDocument, duration} from '@prompthon/promeo-contracts';
const document = parseDocument(json);
console.log(duration(document.graph));
```

All scene times are local integer frames. Global Layer children of Root use project frames. Scene order and outgoing transition overlaps are computed by `scenes()`. Keyframes are stable-ID maps; arrays are atomic conflict units. `diffGraph()` retains certified issue and edge baseline references. A host must reconstruct certified bases from its authoritative Airdrie history and validate the final candidate before commit; client preview helpers do not authorize writes.
