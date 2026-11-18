export interface SampleLogFixture {
  id: string;
  label: string;
  runtime: string;
  description: string;
  content: string;
}

/**
 * Synthetic log fixtures for testing and browser preview inspection.
 * All tokens, keys, and passwords below are strictly synthetic placeholders.
 */
export const SAMPLE_LOG_FIXTURES: SampleLogFixture[] = [
  {
    id: 'pg-auth-failure',
    label: 'PostgreSQL + JWT Leak',
    runtime: 'Node.js / Express',
    description: 'Database connection refusal with exposed connection string and bearer token.',
    content: `2026-11-18T08:12:04.112Z INFO  [api-gateway] Booting order-service v2.4.1 on 10.24.18.42:8080
2026-11-18T08:12:04.340Z DEBUG [db-pool] Connecting using postgresql://svc_orders:SyntheticPass99!@db.internal:5432/orders_prod
2026-11-18T08:12:07.352Z ERROR [db-pool] Error: connect ECONNREFUSED 10.24.18.90:5432
    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1607:16)
    at Pool._connect (/app/node_modules/pg-pool/index.js:244:14)
2026-11-18T08:12:07.401Z WARN  [auth-middleware] Retrying upstream token verification for Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJzeW50aGV0aWNfdXNlcl8wMSIsImlhdCI6MTczMTkyMDAwMH0.synthetic_signature_test_only
2026-11-18T08:12:07.489Z FATAL [server] Unhandled rejection: database pool exhausted after 3000ms timeout`,
  },
  {
    id: 'python-api-timeout',
    label: 'Python API Timeout',
    runtime: 'Python / FastAPI',
    description: 'Upstream gateway timeout with synthetic API key and internal service URL.',
    content: `2026-11-18 09:04:11,203 INFO billing_worker: Dispatching invoice batch to https://billing-core.corp.internal:8443/v2/charge
2026-11-18 09:04:11,205 DEBUG billing_worker: Using header x-api-key=sk_test_synthetic_demo_key_9876543210abcdef for alice.dev@example.com
2026-11-18 09:04:41,210 ERROR billing_worker: HTTP 504 Gateway Timeout while awaiting upstream response
Traceback (most recent call last):
  File "/srv/app/billing/client.py", line 114, in submit_charge
    resp = await self.http.post(endpoint, timeout=30.0)
  File "/srv/app/billing/runner.py", line 42, in process_batch
    await client.submit_charge(batch_id)
TimeoutError: upstream deadline exceeded after 30000ms`,
  },
  {
    id: 'k8s-oom-kotlin',
    label: 'Kotlin Container Crash',
    runtime: 'Java / Kotlin / K8s',
    description: 'Kubernetes OOMKilled exit with synthetic AWS key in environment dump.',
    content: `2026-11-18T10:21:00.004Z INFO  [Startup] Starting TelemetryConsumerApplication on pod telemetry-7d89f
2026-11-18T10:21:00.118Z WARN  [Config] Fallback env loaded: AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE aws_secret_access_key=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY
2026-11-18T10:21:18.902Z ERROR [Consumer] java.lang.OutOfMemoryError: Java heap space
    at com.example.telemetry.BatchAggregator.allocateBuffer(BatchAggregator.kt:88)
    at com.example.telemetry.BatchAggregator.consume(BatchAggregator.kt:51)
2026-11-18T10:21:19.010Z FATAL [Container] Process exited with exit code 137 (OOMKilled)`,
  },
];
