# Architecture

## Roles and transport

The static site ships two WebAssembly builds of the pinned Primus TFHE GLWE NTT library. The **custodian worker** generates a session key and a serialized evaluation key. It packs and encrypts inventory and eligibility, and is the only worker with decryption exports. The **evaluator worker** runs with separate WebAssembly memory and only receives ciphertext, the evaluation key and a public manifest. In file-handoff mode it can run in a separate browser on a different device. The default in-browser route exercises the same worker boundary.

The encrypted request contains a pinned revision, session UUID, issue time, public scenario, two ciphertexts per pool, and the evaluation key. The encrypted reply contains the same public manifest and only result ciphertexts. Binary packets are bounded at 64 MiB plus their header. SHA-256 fingerprints detect changes to request key material and ciphertext. The original custodian checks the manifest and independently compares the decrypted reply before enabling recommendations. Fingerprints serve consistency checks and do not establish who generated a packet.

## Circuit

| Input | Encrypted computation |
| --- | --- |
| Stock and reserve | Encode the two private integers `S, R ∈ 0…3` as `4S + R` and encrypt. The public compiler enumerates all possible values. An interleaved two-output programmable bootstrap yields the encrypted predicates `S ≥ R + dA` and `S ≥ R + dB`. An additional lookup checks `S ≥ R + dA + dB`. |
| Supplier eligibility | Encode approved supplier, current qualification, and separate A and B permissions as four private bits. A second interleaved lookup yields the joint conditions for each order. |
| Allocation matrix | Use encrypted AND to combine individual stock and eligibility. A split uses the two ready bits from distinct pools. A same-pool assignment checks both eligibility bits and the joint stock bit in a chained encrypted AND. |

The input fixture uses padded messages `0…15` within a modulus-32 context and modulus-4 Boolean outputs. The worker returns seven encrypted diagnostic bits per pool and an encrypted row-major full-plan matrix. After decryption, single-order ready bits give partial options. The independent plaintext reference uses successive unit debits against physical pool IDs, with no shared lookup encoder.

## Planning and export

Only matching decrypted and independent results enable planning. An unavailable depot is excluded from the decrypted plan matrix and individual candidates. Availability and work-order priority are held in the custodian tab. The evaluator uses the existing ciphertext manifest and public demand, and receives neither flag. Ranking prefers full coverage, then the configured priority order for partials, then shortest maximum stated lead time, fewest shipments and stable assignment order. Public lead time is an estimate.

A baseline records a summary of a verified snapshot and its top-ranked plan. Edits clear the active ciphertext request, results and export actions. Reevaluation generates a fresh key and request identifier. The comparison displays two different verified snapshots for the same SKU. A result packet from a different custodian session fails the existing manifest check. Baselines and keys are tab-local.

**Export recommendation** produces a fixed JSON schema containing the SKU, selected assignments, allocation type, lead-time estimate and confirmation status. For a partial plan it lists only the assigned work order. If no plan is feasible, this action is disabled. **Export internal audit** separately releases the public snapshot metadata, full feasibility matrix, alternatives and selected plan, including a fully blocked result. Both exports omit raw stock, reserve and eligibility inputs and all cryptographic keys.
