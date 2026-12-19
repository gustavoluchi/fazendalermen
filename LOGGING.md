# Application logging

Use Payload's logger with a stable event name and structured fields. Use HTTP and PostgreSQL spans for latency, traffic and query counts. Avoid per-request success logs.

| Level | Record |
| --- | --- |
| Debug | Seed progress and page revalidation |
| Info | Orders created, access email accepted by the mail provider, successful MCP calls and seed start or completion |
| Warn | Access denials, MCP rate limits, rejected tools and Payload validation failures |
| Error | Unexpected request, lookup, delivery, tool and seed failures |

OpenObserve counts severity numbers 17 and above as application errors. Filter the default logs stream by service_name = 'fazendalermen' and event. Follow trace_id to related spans when available. A failed operation can produce multiple records, so error counts measure logs, not unique failed requests.

Use the route template, never the requested URL. Keep customer details, credentials, email content, raw exception messages, SQL, headers, request bodies and tool arguments out of logs. MCP audit events include internal actor and client identifiers. Restrict access accordingly.

The field allowlist in src/utilities/logger.ts applies to structured Payload and Next.js request error logs. Development can also print plain framework messages below warning level. Separate framework output, browser consoles and automatically captured trace attributes are outside this filter. Check trace and collector redaction separately before granting access.

PAYLOAD_LOG_LEVEL defaults to info. Set OTEL_EXPORTER_OTLP_ENDPOINT to export logs. Verify changes with pnpm test:int against a disposable database.
