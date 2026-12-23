# Release audit

Production code checkpoint: `b7019f7`. The critical FHE checkpoint is `6ff00cf` and remains available under the local recovery branch `recovery/primus-gate`. The production site uses the existing Vercel Hobby account. [Production app](https://depotweave.vercel.app/)

| Builder criterion | Verified result | Release boundary |
| --- | --- | --- |
| Technical complexity | Primus TFHE performs programmable and interleaved lookups, encrypted supplier gating, and a chained joint-demand circuit. All 23 full assignments and 63 per-pool flags in the four encrypted scenarios matched an independently written reference. A separate evaluator browser imported a ciphertext-only packet and returned a result the original custodian decrypted and checked. | The shared manifest and reference check provide consistency at the custodian. The remote evaluator does not produce an independently verifiable execution proof. |
| Practical feasibility and utility | North could serve either order in isolation. The combined North assignment was blocked by its reserve, East enabled a split, and West was excluded by qualification. The app ranked the feasible split and exposed partial alternatives. It rejected duplicate pool IDs and invalidated outdated exports. | The workflow covers one SKU, two orders and up to three pools. A source depot must confirm stock and permissions before fulfillment. |
| Completeness and UI | The release includes editable inputs, encrypted file handoff, a keyboard-operable isometric route inspector, a route-table fallback and JSON report export. Desktop and 390 CSS-pixel Chrome checks passed, including reduced motion. The final packet contains production captures and reproduction links. | The mobile check used a Chrome viewport and touch emulation. Formal Builder eligibility remains unconfirmed. |

[Automated tests](../tests/circuit.test.mjs) · [Browser audit](browser-audit.json) · [Desktop capture](screenshots/desktop.jpg) · [Mobile capture](screenshots/mobile.jpg) · [Review packet](../output/pdf/DepotWeave.pdf)

The checked-in module digests are:

```text
c23c3d19c299cdfb457d96733dfa97036c5719232a5c297e0f575217720bbe2a  public/client.wasm
1457e0c3f32245671cd661229047e53b4fd37c4a966550bb180de6f0bc97c8f2  public/evaluator.wasm
```
