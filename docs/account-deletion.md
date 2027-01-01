# Handling an account deletion request

The Privacy Policy promises: delete or anonymize within 30 days of the request, except records the law requires.

Deleting from the live database needs the owner's approval. Do not put a real person's details in this repository.

1. **Confirm the sender.** The request comes from the account's address, or the person proves it is theirs. Note the date: the 30 days start here.
2. **Send a copy first** if they asked for one.
3. **Billing.** Check Whop for an active membership and cancel it, so they are not charged again.
4. **Find the IDs.** In Supabase, `profiles` by email gives `id` (the Supabase auth user) and `clerk_id`.
5. **Supabase**, by `clerk_id`:

| Table | Column |
|---|---|
| `optimization_logs` | `user_id` |
| `snippets` | `user_id` |
| `projects` | `user_id` |
| `credit_reservations` | `clerk_id` |
| `credit_ledger` | `profile_clerk_id` |
| `profiles` | `clerk_id` |

   Check the live column names before deleting. `whop_webhook_events` (`profile_clerk_id`) holds billing notices: keep what tax and dispute rules require, and remove the rest.

6. **Supabase Auth:** delete the user with the `id` from step 4.
7. **Clerk:** delete the user.
8. **PostHog:** delete the person and their events. Look under the Clerk ID and the email.
9. **Mail:** delete their messages, except what is needed to show the request was handled.
10. **Reply** that it is done, and say what was kept and why.

Rate-limit entries in Upstash expire by themselves.
