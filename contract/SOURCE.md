# Source of the contract copies

## `companion-cli-v4.json` (read by the launch hook)

`companion-cli-v4.json` in this folder is a byte-for-byte copy of `docs/contracts/companion-cli-v4.json` in STAIxBWLB/agent-hub.

- Copied from: agent-hub release tag `v0.58.0`, commit `56c1f94876dbe6cd5db88d78c3c3a65d41644f23` (agent-hub#2066).
- ahub version: 0.58.0.
- SHA-256 of the copy: `9d96bc7acbf6a39eff01450708720608d0ef1645063f56ee39b4d8e538743230`.
- Adds `launch-line --command <launch command>` while retaining the v3 argument form. The companion passes Orca's original command as one argv element and reads only the listed response fields. ahub owns shell parsing, executable validation and daemon-version refusal.

## `companion-cli-v2.json` (read by the companion)

`companion-cli-v2.json` in this folder is a byte-for-byte copy of `docs/contracts/companion-cli-v2.json` in STAIxBWLB/agent-hub.

- Copied from: agent-hub release tag `v0.53.0`, commit `ca87f7da5993b676c3273f1276d32342f7167a39` (the file came in with agent-hub PR #1940, agent-hub#1811 T5).
- ahub version: 0.53.0 (released 2026-12-05; the contract's `since`).
- SHA-256 of the copy: `716bd93c6121e41c9ee4a66a8430e7eaed7736ffbd64d7a68e89c44b38f4365b`.
- It lists everything v1 lists, unchanged (the contract test checks this), and adds `launch-line`, the peers' `orcaPaneKey` and `accountLabel`, and fields this companion does not read.

## `companion-cli-v1.json` (kept: hubs before 0.53.0 answer in it)

`companion-cli-v1.json` in this folder is a byte-for-byte copy of `docs/contracts/companion-cli-v1.json` in STAIxBWLB/agent-hub.

- Copied from: agent-hub PR #1388 (branch `feat/1387-companion-contract`), head `0c427dd06a600fb0003977a8bde75bec097eb3e9`.
- ahub version: 0.37.0 (unreleased at the time of the copy).
- SHA-256 of the copy: `ea99c0227061234b54d20deb8a0ad4aaa3266643e611ae6baa7f410f57cd8cb8`.
- Status: copied before #1388 merged. If its review changes the file, copy it again and update this record.
- History: the first copy (head `b2ec055d504658e3d280a64c3810bc79f494352d`) used `<root>` for the console selector and did not list `--project <id|root> ui`; the head above uses `<id|root>` for both. The Orca companion uses neither form, so no test changed.

Never edit a contract JSON to suit this repository. A change belongs to agent-hub; a new contract version arrives here as a copy of the released file. `test/companion-cli-contract.test.ts` checks the launch hook against v4, the unchanged v2 paths, and v2 against v1.
