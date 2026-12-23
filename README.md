# DepotWeave

**Private inventory. Smarter allocation.**

[Production workspace](https://depotweave.vercel.app/) · [Review packet](output/pdf/DepotWeave.pdf) · [Architecture](docs/ARCHITECTURE.md) · [Trust boundaries](docs/SECURITY.md) · [Release audit](docs/RELEASE-AUDIT.md)

DepotWeave evaluates emergency spare-part allocations without showing the evaluator inventory, reserve thresholds, or supplier eligibility. A custodian encrypts a synthetic snapshot. Primus TFHE returns encrypted feasibility checks. The custodian decrypts them, compares them to an independent reference, and ranks feasible recommendations.

## Reproduce the result

1. On the first visit you can watch or skip the six-second illustrative introduction. **Replay Intro** opens it again. Choose **Evaluate privately** for the actual cryptographic run. The example uses one servo-module SKU, two work orders and three supply pools.
2. Both work orders can draw one unit from North separately. North holds two with one protected unit, so the matrix blocks **North → North** on joint demand. The **North / East** split ranks first. West is blocked by qualification. Choose **Export recommendation** to share just the selected assignments. Use **Export internal audit** under the full matrix when an authorized reviewer needs the alternatives and complete feasibility results.
3. For the two-device workflow, choose **Prepare encrypted request** and **Export request**. Keep the original custodian tab open. Open [Evaluator](https://depotweave.vercel.app/?role=evaluator) in a different browser or device, import the request and choose **Evaluate ciphertext**. Export the result, then import it in the original custodian tab. Both workflows use the same evaluator module and independently compare the decrypted result.
4. Choose **Pin as baseline**. Open East supplier and mark it **Depot unavailable**. Set North’s declared lead time to seven hours and select **Order B** as priority. Evaluate again. The comparison shows **Full → Partial**, two shipments becoming one, and five declared hours becoming seven. The reserve conflict at North still blocks taking both units. Mark North unavailable and increase Order B to two units to verify a fully blocked snapshot.

The baseline stores only a tab-local summary of a completed evaluation. Edits invalidate the active recommendation, but keep the baseline. Compare results for the same SKU. Public availability filters completed encrypted feasibility results, and declared lead time and priority rank the remaining plans after local decryption.

The workspace supports one SKU, two orders of one or two units each, and up to three pools with stock and reserves of zero to three. Exported recommendations require source confirmation. The app does not reserve stock or dispatch shipments.

## Local build and tests

With Node.js 24:

```sh
npm test
npm run build
npm run dev
```

Open `http://127.0.0.1:4185`. The checked-in WASM files support tests and static builds without downloading Rust dependencies. To rebuild both modules, use Rust stable with the wasm target:

```sh
rustup target add wasm32-unknown-unknown
sh build-wasm.sh
npm test
```

The source is pinned to Primus FHE revision `15eb8a37d10edbfc63164f2474f2ebb0bd490917`. The included MIT notice covers upstream code. `primus-transport.patch` adds size and coefficient checks to import serialized evaluator material. It does not change the cryptographic operations or fixture parameters. [Primus FHE](https://github.com/primus-labs/primus-fhe) · [Upstream license](PRIMUS-LICENSE-MIT.txt)

The genuine WASM tests evaluate all 16 stock/reserve pairs and all 16 eligibility masks for each of the four demand combinations. Mask tests cover both sufficient and fully reserved stock. The suite compares 599 full-plan outcomes and 1,407 per-pool predicates across 68 encrypted scenarios with the independent plaintext reference.

Original [wordmark](public/depotweave-logo.svg), [app icon](public/icon-512.png), and [social preview](public/depotweave-preview.png) are included.

The project is a synthetic-data prototype. Primus labels its current library and fixture parameters experimental. Formal Builder eligibility remains unconfirmed.
