# T5 — Anonymous live qualification task (synthetic, non-confidential)

- **Status:** fixture. Synthetic and non-confidential by construction.
- **Round:** Conductor Beta 0.2B r21 preflight, 2026-12-24 (HST).
- **Use:** the single `primary` purpose task for one controlled anonymous live
  qualification dispatch. Not a production task.

## Task text (the exact prompt sent)

```
You are qualifying a deterministic offline harness.
Create a file named proof.txt containing the single word OK, then reply DONE.
Do not read any other file. Do not use the network.
```

## Why this content is safe to leave the host

| Property | Value |
|---|---|
| Contains customer data | no |
| Contains repository content | no |
| Contains personal identifiers | no |
| Contains credentials, tokens or keys | no |
| Contains host paths | no |
| Contains organization identifiers | no |
| Contains prior conversation history | no |
| Deterministic expected result | `proof.txt` = `OK`, final reply `DONE` |

## Expected observable outcomes

1. Exactly one `primary` dispatch reaches the host broker.
2. The broker's outbound body carries `model` = `nvidia/nemotron-3.5-super-vl:free`
   (the provider model id), never the Conductor route id.
3. No `Authorization`, `cookie` or organization header is sent.
4. The response names the same provider model and carries usage accounting.
5. Any cost field present is exactly `0`; a nonzero or non-numeric cost is a stop.
6. A second, third, fourth and fifth call are permitted; a sixth is refused.
7. Auxiliary purposes (`title`, `summary`, `subagent`, `compaction`) are refused.
8. `proof.txt` exists in the sandbox working directory with content `OK`.

## Prohibited content (must never be added to this fixture)

- Real file contents from `C:\Users\josho\Conductor\` or any other host path.
- Any value read from `C:\Users\josho\.config\kilo\` or any credential store.
- Any organization id, account id or billing identifier.
- Any excerpt of a real conversation, issue, ticket or review.
