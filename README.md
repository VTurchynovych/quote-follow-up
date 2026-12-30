# Quote follow-up

A customer answers while a reminder is waiting in the queue. A second customer books a visit. Does the system still prepare both messages?

![Three candidates at 16:00 UTC. A reply and a booking leave one draft at 16:02.](docs/preview.svg)

**Try it in a minute.** [Download the project](https://github.com/VTurchynovych/quote-follow-up/archive/refs/heads/main.zip), extract it and open `demo/index.html`. Turn the booking or reply off and watch the count change. Pick a quote to see the reason. Download the input and decisions together as JSON. The demo runs offline in English and Polish.

## What changes in two minutes?

At 16:00 UTC, three of eight quotes are due and eligible. During a final check the queue can shrink. A newly eligible quote waits for another run.

| Quote | Evidence in the second snapshot | Result |
| --- | --- | --- |
| Q-041 | Reply at 16:01 | Stop |
| Q-042 | Appointment at 16:02 | Stop |
| Q-043 | The same permission event arrived twice | One draft for review |
| Q-044 | No permission on record | Stop |
| Q-045 | The last send has no known outcome | Investigate before retrying |
| Q-046 | Previous delivery is recorded | Stop |
| Q-047 | The deadline is still ahead | Wait |
| Q-048 | Two different payloads use the same event ID | Inspect the conflict |

The [example batch](examples/batch.json) and [expected results](examples/decisions.json) are fictional. No customer data, accounts, API keys or messaging services are involved.

## Reproduce the result

### Node.js

Tested with Node.js 24. No package install is needed.

```sh
node src/run.cjs
node --test test/policy.test.cjs
```

To try your own fictional batch, pass a JSON file to `node src/run.cjs my-batch.json`. Timestamps use whole seconds in UTC, for example `2026-03-16T16:01:00Z`. The two arrays `events` and `arrivals` contain the initial evidence and events that appeared between checks.

### n8n

Import [quote-review.json](n8n/quote-review.json) into a test workspace and execute it manually. Select **Draft allowed?** to see a single item in the preview branch and seven in the withheld branch. The last node compares all eight outcomes with the fixture. The sample has no schedule and no outbound connections.

I ran the exported workflow locally with n8n 2.50.22. The [run summary](examples/verified-run.json) keeps only node names, output counts and final decisions. To regenerate the workflow after a change, run `node n8n/build.cjs`. The [builder](n8n/build.cjs) embeds the same [decision function](src/policy.js) used by the browser and the CLI.

## Design choices

- **One event key per source.** Identical redeliveries count once. Reused keys with different payloads put the affected quotes on hold. Missing quote references stop the batch.
- **An opt-out stays in force.** A reply, acceptance, booking or prior send also blocks a draft. An uncertain delivery requires a human check.
- **The review key stays stable.** Each eligible quote receives the same draft key across replays. The example models one reminder per quote.
- **The boundary is deliberate.** A second snapshot can catch a late reply. A customer could still reply after that check. A live implementation would need current source reads, a persistent record of claimed drafts, atomic checks at handoff and reconciliation after an uncertain send.

The sample works with one fictional business in memory. It makes no claim of a live field-service integration or a guaranteed delivery outcome.
