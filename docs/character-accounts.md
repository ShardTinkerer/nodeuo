# Account characters

NodeUO accounts have independent characters in stable slots. The shard controls
how many characters may be created; the browser, native UO protocol, account
storage, administrator views and desktop launcher use the same policy.

## Configuration

`UO_CHARACTER_SLOTS` accepts an integer from **1 through 7**. The default is
**5**. Invalid values stop startup with a configuration error.

PowerShell:

```powershell
$env:UO_CHARACTER_SLOTS = '7'
pnpm server
```

POSIX shell:

```sh
UO_CHARACTER_SLOTS=7 pnpm server
```

The desktop launcher exposes **Character slots** in Settings and retains the
chosen value. Restart the server to apply a changed limit.

Lowering the limit preserves all existing characters and their slot numbers.
Those characters can still be played or deleted by a client that supports their
slots. Creating another character requires both an empty slot below the current
creation limit and a total character count below that limit. For example, an
account with characters in slots 1 and 7 can still select both after changing
the limit to 2, but cannot create a third character.

Each avatar retains its own name, inventory and bank, skills, appearance and
world position. Existing account-wide progression remains shared by the account.
Only one character from an account can be in the world at a time.

## Legacy saves

Old `mobileSerial` bindings and pre-existing `characters` arrays migrate
automatically. Slot holes remain holes; changing the limit does not truncate
the stored roster. The old `mobileSerial` field remains an alias for the last
selected character for existing consumers.

World ownership is checked before a saved binding is used. A display-name
match alone cannot claim a player or NPC. Missing, foreign or otherwise invalid
bindings are retained in a bounded `characterBindingRepairs` record for operator
inspection and freed from the selectable roster. No foreign entity is deleted
or reassigned during that repair.

Back up the shard before the upgrade. Account roster metadata and monotonic
serial high-water metadata are additive to the existing SQLite schema. Restore
the pre-upgrade save when rolling back to code without multi-character support.

## Creating and deleting

Character creation commits the account slot, avatar and complete initialized
inventory in one SQLite transaction before confirming entry into the world.
Failure leaves neither a new binding nor partial equipment behind. Requests to
the same account are blocked while a mutation is pending.

Deleting an offline character removes its account slot, avatar, equipped gear,
backpack, bank box and nested personal items together. Other slots and shared
account progression are retained. A successful deletion is confirmed by the
authoritative roster refresh; clients do not optimistically remove a character.
Serial numbers are never reused, including after deleting the last character
and restarting after a crash.

Deletion is refused while another character on the account is online or while
the target has unresolved world obligations. Transfer or settle owned houses,
boats, player vendors and auctions; release controlled or stabled pets first.
Leave active or recruiting activities before deletion; completed activity
history remains available and does not block it.
Classic UO returns a standard deletion refusal rather than a detailed list of
obligations. Check the ownership and activity categories above before retrying.
These guards prevent abandoned property, pets, payments or bids.

An administrator cannot delete a non-empty account directly. Resolve each
character's obligations and delete it through character selection first;
deleting an account never silently removes character assets.

## Client compatibility

Standard UO packets remain authoritative: `0xA9` for the roster, the normal
creation/selection requests, `0x85` for deletion refusal, and `0x86` for roster
refresh. Valid creation refusals use `0x53` without forcing a disconnect.

Classic roster flags encode 1, 5, 6 or 7 slots, and older client versions have
lower physical capacities. A custom limit of 2–4 therefore retains the standard
five-entry wire roster and is enforced on the server. The NodeUO browser learns
the exact creation limit through a separate `protocol.session` selection offer.
Its phase and offer identifier isolate that negotiation from in-world features.
Classic connections receive no private JSON.

The browser can also select sparse slots and process roster updates from
external emulators without negotiating NodeUO features. UO transport encryption
is intentionally unsupported; configure native clients and emulators for
plaintext UO. Browser TLS belongs to the deployment reverse proxy.

## Automated verification

Run:

```sh
pnpm test
pnpm --filter @uo/client run smoke:character-roster
pnpm audit:characters:e2e
```

The roster fixture renders and exercises the actual login UI at desktop and
narrow viewport sizes. The process E2E starts the deployed server six times,
uses three forced crashes with periodic saves disabled, and checks sparse slots,
limits 1/3/7, preserved access after lowering the limit, atomic inventory/roster
creation and deletion, and fresh serials after deleting every character.
Artifacts are written under the ignored `artifacts/` and menu screenshot paths.

Live native-client and external-emulator verification is performed separately
by the shard operator.
