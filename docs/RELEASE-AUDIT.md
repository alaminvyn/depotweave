# Flagship release audit

The final branding deployment is `0a1892e` and retains the verified flagship application logic at `f28f687`. The pre-branding package remains recoverable at `d275f66`. The prior release is recoverable at `59b383f` under `recovery/pre-flagship-59b383f`. The original FHE gate remains recoverable at `6ff00cf`. [Production workspace](https://depotweave.vercel.app/)

| Criterion | Evidence and scope |
| --- | --- |
| Technical complexity | Primus TFHE programmable lookups, encrypted qualification and the chained joint-reserve circuit drive feasibility. The expanded suite compared 599 assignment outcomes and 1,407 predicates in 68 encrypted scenarios. Ranking and outage filters run after local decryption. |
| Practical feasibility and utility | Separately verified snapshots moved from a two-shipment North/East plan to a priority-B partial plan at seven declared hours when East was unavailable. Closing North next produced no allocation. The prototype covers a single SKU, two jobs and up to three supply pools. Site confirmation remains required. |
| Completeness and UI | The light industrial workspace includes a 6.1-second illustrative intro, accessible facility inspection and fallback table, snapshot comparison, an explicit internal audit export, and a separate evaluator. Desktop and mobile Chromium were tested. |
| Originality | The application combines joint reserve conflict detection, outage rehearsal and limited disclosure in an original industrial visualization. Market-wide novelty and formal Builder eligibility remain unconfirmed. |
| Genuine Primus integration | Both shipped WASM binaries retain their prior verified hashes. The production browser independently compared each of the three allocation snapshots to the plaintext reference. The illustrative intro runs without FHE. |
| Security and confidentiality | The evaluator opened ciphertext-only files and never loaded the custodian module during the browser test. The selected-plan export excludes private inputs and unselected pools. A single trusted custodian, experimental parameters and output inference remain limitations. Independent cryptographic certification remains unavailable. |
| Independent reviewer reproducibility | The separate evaluator round trip, malformed packet rejection, automated reference tests and public reproduction steps were verified. |

[Final branding check](branding-audit.json) · [Flagship browser audit](flagship-browser-audit.json) · [Prior handoff audit](browser-audit.json) · [Prior export audit](export-audit.json) · [Desktop](screenshots/desktop.jpg) · [Mobile](screenshots/mobile.jpg) · [Introduction](screenshots/intro.jpg) · [Evaluator](screenshots/evaluator.jpg) · [DepotWeave.pdf](../output/pdf/DepotWeave.pdf)

```text
c23c3d19c299cdfb457d96733dfa97036c5719232a5c297e0f575217720bbe2a  public/client.wasm
1457e0c3f32245671cd661229047e53b4fd37c4a966550bb180de6f0bc97c8f2  public/evaluator.wasm
```
