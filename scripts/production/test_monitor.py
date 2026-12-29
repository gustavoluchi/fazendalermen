import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

with patch.dict(os.environ, WEB_UUID="web", DB_PREFIX="db", ALERT_TO="test@example.invalid"):
    import monitor


class MonitorTest(unittest.TestCase):
    @patch.object(monitor, "docker")
    @patch.object(monitor, "inspect")
    def test_worker_follows_release_and_recovers(self, inspect, docker):
        web = {"Id": "current", "Image": "sha256:image"}
        worker = {"Config": {"Labels": {"fazenda.web": "current"}},
                  "State": {"Running": True, "Health": {"Status": "healthy"}}}
        inspect.return_value = [worker]
        issues = []
        monitor.reconcile(web, {}, issues)
        docker.assert_not_called()
        worker["State"]["Running"] = False
        monitor.reconcile(web, {"DATABASE_URL": "secret", "UNRELATED": "skip"}, issues)
        self.assertEqual([c.args[0] for c in docker.call_args_list], ["stop", "rm", "run"])
        self.assertIn(web["Image"], docker.call_args.args)
        self.assertNotIn("secret", docker.call_args.args)
        self.assertNotIn("UNRELATED", docker.call_args.kwargs["env"])
        self.assertTrue(issues)
        worker["Config"]["Labels"]["fazenda.web"] = "previous"
        worker["State"]["Running"] = True
        docker.reset_mock()
        issues.clear()
        monitor.reconcile(web, {}, issues)
        self.assertEqual(docker.call_count, 3)
        self.assertFalse(issues)

    @patch.dict(os.environ, DB_PREFIX="db")
    @patch.object(monitor, "inspect", return_value=[{"State": {"Running": True}, "Id": "db"}])
    @patch.object(monitor, "docker")
    def test_queue_states(self, docker, inspect):
        for flags, expected in [("f|f", 0), ("t|f", 1), ("f|t", 1), ("t|t", 2)]:
            docker.return_value = "SET\n" + flags
            issues = []
            monitor.check_queue(issues)
            self.assertEqual(len(issues), expected)

    @patch.dict(os.environ, ALERT_TO="test@example.invalid")
    @patch("urllib.request.urlopen")
    def test_notification_cooldown_and_recovery(self, send):
        config = {"RESEND_API_KEY": "fake"}
        with TemporaryDirectory() as tmp, patch.object(monitor, "STATE", Path(tmp) / "alerts"):
            send.return_value.__enter__.return_value.read.return_value = b'{"id":"ok"}'
            monitor.notify(config, [])
            send.assert_not_called()
            monitor.notify(config, ["failure"])
            monitor.notify(config, ["failure"])
            self.assertEqual(send.call_count, 1)
            monitor.notify(config, [])
            self.assertEqual(send.call_count, 2)
            self.assertIn(b"Recuper", send.call_args.args[0].data)

    @patch.object(monitor, "notify")
    @patch.object(monitor, "check_logs", side_effect=TimeoutError)
    @patch.object(monitor, "check_queue", side_effect=RuntimeError)
    @patch.object(monitor, "reconcile")
    @patch.object(monitor, "inspect", return_value=[{
        "Config": {"Env": []},
        "State": {"Running": True, "Health": {"Status": "healthy"}},
    }])
    @patch("builtins.print")
    def test_query_failure_is_logged_without_an_email_alert(
        self, log, inspect, reconcile, check_queue, check_logs, notify
    ):
        monitor.main()
        log.assert_any_call("OpenObserve", "TimeoutError")
        notify.assert_called_once_with({}, ["falha ao consultar banco"], False)

    @patch("urllib.request.urlopen")
    def test_retired_query_alert_does_not_send_a_recovery_email(self, send):
        with TemporaryDirectory() as tmp, patch.object(monitor, "STATE", Path(tmp) / "alerts"):
            monitor.STATE.write_text(json.dumps({
                "sent": 0,
                "issues": ["falha ao consultar OpenObserve"],
            }))
            monitor.notify({}, [])
            send.assert_not_called()


if __name__ == "__main__":
    unittest.main()
