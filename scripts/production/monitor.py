#!/usr/bin/env python3
"""Reconcile the auction worker with the healthy Coolify release and report faults."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

WEB = os.environ["WEB_UUID"]
WORKER = "fazenda-auction-worker"
STATE = Path("/var/lib/fazenda-monitor/alerts.json")
LEGACY_OPENOBSERVE_QUERY_ALERT = "falha ao consultar OpenObserve"
KEYS = """DATABASE_URL NODE_ENV PAYLOAD_SECRET BETTER_AUTH_SECRET NEXT_PUBLIC_SERVER_URL
PAYLOAD_PUBLIC_SERVER_URL MCP_RESOURCE_URL COMPANY_NAME SITE_NAME RESEND_API_KEY
EMAIL_FROM_ADDRESS EMAIL_FROM_NAME SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASS
OTEL_EXPORTER_OTLP_ENDPOINT OTEL_EXPORTER_OTLP_HEADERS AUCTION_SETTLEMENT_DELAY_ALERT_MS
AUCTION_ALERT_WEBHOOK_URL""".split()


def docker(*args, data=None, env=None):
    return subprocess.run(["docker", *args], input=data, env=env, text=True,
                          capture_output=True, timeout=35, check=True).stdout.strip()


def inspect(prefix):
    ids = docker("ps", "-aq", "--filter", "name=^/" + prefix).split()
    return json.loads(docker("inspect", *ids)) if ids else []


def environment(container):
    return dict(pair.split("=", 1) for pair in container["Config"]["Env"])


def health(container):
    state = container["State"]
    return state.get("Health", {}).get("Status") if state["Running"] else "stopped"


def reconcile(web, config, issues):
    workers = inspect(WORKER + "$")
    if workers:
        worker = workers[0]
        owner = (worker["Config"]["Labels"] or {}).get("fazenda.web")
        if not owner:
            raise RuntimeError("Unmanaged container")
        if owner == web["Id"]:
            if health(worker) == "healthy":
                return
            if health(worker) == "starting" and worker["RestartCount"] < 3:
                return
            issues.append("worker parado ou sem heartbeat")
        docker("stop", "-t", "25", WORKER)
        docker("rm", WORKER)
    env = {k: config[k] for k in KEYS if k in config}
    env["OTEL_SERVICE_NAME"] = "fazendalermen-worker"
    bootstrap = """
import {registerOpenTelemetry} from './src/instrumentation.node.ts'
registerOpenTelemetry()
const {createPayloadLogger} = await import('./src/utilities/logger.ts')
const {default:pino} = await import('pino')
pino(createPayloadLogger().options).info({event:'auction.worker_started'})
await import('./scripts/close-auctions.ts')
"""
    docker("run", "-d", "--name", WORKER, "--label", "fazenda.web=" + web["Id"],
           "--network", "coolify", "--restart", "unless-stopped", "--init",
           "--log-opt", "max-size=10m", "--log-opt", "max-file=3",
           "--health-cmd", "node /app/scripts/auction-worker-health.cjs",
           "--health-interval", "15s", "--health-timeout", "5s",
           "--health-start-period", "45s", "--health-retries", "2",
           *["--env=" + k for k in env], web["Image"], "node", "--import", "tsx",
           "--input-type=module", "-e", bootstrap, env={**os.environ, **env})


def check_queue(issues):
    db = os.environ["DB_PREFIX"]
    container, = [c for c in inspect(db) if c["State"]["Running"]]
    result = docker("exec", "-i", container["Id"], "sh", "-c",
                    'exec psql -XAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
                    data="""
SET statement_timeout = '5s';
SELECT EXISTS (SELECT FROM auctions WHERE status='scheduled'
  AND ends_at < now()-interval '2 minutes'),
EXISTS (SELECT FROM auction_notifications WHERE status='failed'
 OR (status='pending' AND next_attempt_at < now()-interval '5 minutes')
 OR (status='processing' AND updated_at < now()-interval '5 minutes'));
""")
    delayed, backlog = result.splitlines()[-1].split("|")
    if delayed == "t":
        issues.append("encerramento atrasado")
    if backlog == "t":
        issues.append("notificações atrasadas ou com falha")


def check_logs(issues):
    container, = [c for c in inspect("fazenda-openobserve-") if c["State"]["Running"]]
    env = environment(container)
    auth = env["ZO_ROOT_USER_EMAIL"] + ":" + env["ZO_ROOT_USER_PASSWORD"]
    now = int(time.time() * 1e6)
    query = {"sql": """SELECT _timestamp FROM "default"
      WHERE service_name IN ('fazendalermen','fazendalermen-worker')
      AND COALESCE(body, '') <> 'browser.error'
      AND (severity_number >= 17 OR body IN ('order.email_failed','rate_limit.store_fallback'))
      LIMIT 1""", "start_time": now - 300000000, "end_time": now, "size": 1}
    req = urllib.request.Request("http://127.0.0.1:5080/api/default/_search?type=logs",
        json.dumps({"query": query}).encode(), headers={"Content-Type": "application/json",
        "Authorization": "Basic " + base64.b64encode(auth.encode()).decode()})
    with urllib.request.urlopen(req, timeout=10) as response:
        if json.load(response)["hits"]:
            issues.append("erro de aplicação no OpenObserve")


def notify(config, issues, test=False):
    previous = json.loads(STATE.read_text()) if STATE.exists() else {}
    previous_issues = [issue for issue in previous.get("issues", [])
                       if issue != LEGACY_OPENOBSERVE_QUERY_ALERT]
    now = int(time.time())
    if not test and previous_issues == issues:
        if not issues or now - previous["sent"] < 3600:
            return
    subject = "[TESTE] Monitor ativo" if test else ("Alerta" if issues else "Recuperação")
    message = {"from": config.get("EMAIL_FROM_ADDRESS") or "contato@fazendalermen.com.br",
               "to": [os.environ["ALERT_TO"]], "subject": subject + " — Fazenda Lermen",
               "text": ", ".join(issues) or "Monitor de leilões e aplicação sem falhas detectadas."}
    req = urllib.request.Request("https://api.resend.com/emails", json.dumps(message).encode(),
        headers={"Authorization": "Bearer " + config["RESEND_API_KEY"],
                 "Content-Type": "application/json", "User-Agent": "fazenda-monitor/1"})
    with urllib.request.urlopen(req, timeout=12) as response:
        if not json.load(response).get("id"):
            raise RuntimeError("Resend rejected alert")
    if not test:
        temp = STATE.with_suffix(".tmp")
        temp.write_text(json.dumps({"sent": now, "issues": issues}))
        temp.replace(STATE)


def main():
    issues = []
    containers = inspect(WEB + "-")
    web = next((c for c in containers if health(c) == "healthy"), None)
    # Keep the alert path available during a web deployment or outage.
    source = web or next(iter(inspect(WORKER + "$") or containers), None)
    if not source:
        raise RuntimeError("No web or worker container for alert transport")
    config = environment(source)
    if not web:
        issues.append("aplicação indisponível")
    else:
        try:
            reconcile(web, config, issues)
        except Exception as exc:
            print("worker:", type(exc).__name__)
            issues.append("falha ao iniciar worker")
    for check, label, alert in [(check_queue, "banco", "falha ao consultar banco"),
                                (check_logs, "OpenObserve", None)]:
        try:
            check(issues)
        except Exception as exc:
            print(label, type(exc).__name__)
            if alert:
                issues.append(alert)
    print(issues or "OK")
    notify(config, issues, "--test" in sys.argv)


if __name__ == "__main__":
    main()
