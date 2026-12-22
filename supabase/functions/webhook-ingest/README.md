# Webhook intake

The function writes with the Supabase service role. Configure a strong, unique
`WEBHOOK_INGEST_SECRET` in the function's secret store and have trusted senders
send it in the `X-Webhook-Secret` header over HTTPS. Without the secret the
function returns 503; missing or incorrect credentials return 401. Existing
senders must be updated before this version is deployed.

The secret is an additional application-level check; any Supabase gateway JWT
verification configured for the function still applies. Keep the secret out of
client bundles, source control, logs, and public webhook URLs. A shared secret
does not authenticate individual providers or prevent replay. For providers
that support signed webhooks, implement and validate their specific signature
and timestamp protocol before relying on this endpoint for sensitive actions.
