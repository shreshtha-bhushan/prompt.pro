# Items deleted on the web stay deleted: design

Date: 27 December 2026. Shreshtha picked approach A on 27 December 2026. "My call" marks what Claude filled in.

## Why

The popup uploads everything on the device that the account doesn't have. It can't tell "never uploaded" from "deleted on the web", so a prompt or history item deleted on the dashboard comes back. A renamed prompt comes back as a second copy under its old name. Our privacy text says saved text stays only "until you delete it".

## Approaches

- **A. The device remembers what the account already had (picked).** Extension only, and context notes already work this way. A wrong guess can be repaired, because the account holds the original.
- **B. The server remembers deletions.** Also covers older extension versions, but needs a live database change, keeps a trace of deleted text, and gets in the way of saving the same prompt again on purpose.
- **C. A now, B later** if older versions prove to be a problem.

## The rule

An item **was in the account** when it has an account id (it was read from there) or is marked `synced` (it was sent there and the server confirmed it).

| On the device | In the account's answer | The popup |
|---|---|---|
| any | yes | shows the account's copy |
| never in the account | no | uploads it, then marks it `synced` |
| was in the account | no | removes it here, and doesn't upload it |

- Signing out uploads only items that were never in the account.
- A prompt saved in the popup is marked once the account confirms it.
- Only what was known **before** the account was read can count as deleted. Something saved while the answer is on its way is kept.
- **Long lists (my call).** The account answers with its newest 500 saved items (prompts and notes together) and its newest 50 history items. If the 500 are full, a missing prompt may just be older, so it stays here and isn't uploaded. History keeps only the newest 50 on the device anyway, so a missing item is always removed here; if it was only older, the account still has it.
- **Failed reads (my call).** The server answers with an error, not an empty list, when it can't read the history. An empty list would look like "everything was deleted".

## Limits

- A device on an older extension version can bring an item back until it updates.
- An item sent by an older version, and not read back since, may come back once after the update.
- If the newest upgrade is deleted on the web and the same prompt then gives exactly the same result before the popup is opened, that result isn't kept in the history.

## Release

No database change. Deploy the web app before releasing the extension.
