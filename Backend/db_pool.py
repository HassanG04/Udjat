"""Keep Databricks SQL connections open between requests.

Opening a Databricks connection takes about 2-3 seconds, and every account request used to open a new one
(one for the sign-in check, one for the query). Reusing a few open connections makes each query take a
fraction of a second once the SQL warehouse is awake.
"""

import logging
from queue import Empty, LifoQueue
import threading
import time

LOG = logging.getLogger(__name__)


class ConnectionPool:
    def __init__(self, connect, size=4, max_age=20 * 60):
        self._connect = connect
        self._idle = LifoQueue(maxsize=size)
        self._max_age = max_age
        self._lock = threading.Lock()

    def _take(self):
        while True:
            try:
                conn, born = self._idle.get_nowait()
            except Empty:
                return self._connect(), time.monotonic(), False
            if time.monotonic() - born < self._max_age:
                return conn, born, True
            self._close(conn)                      # too old: the server may have dropped it

    def _give(self, conn, born):
        try:
            self._idle.put_nowait((conn, born))
        except Exception:
            self._close(conn)

    @staticmethod
    def _close(conn):
        try:
            conn.close()
        except Exception:
            pass

    def run(self, work, *, retry=True):
        """Call work(conn). A reused connection that fails is replaced once (reads only)."""
        conn, born, reused = self._take()
        try:
            result = work(conn)
        except Exception:
            self._close(conn)
            if retry and reused:
                LOG.info("Databricks connection was stale; reconnecting")
                conn, born, _ = self._connect(), time.monotonic(), False
                try:
                    result = work(conn)
                except Exception:
                    self._close(conn)
                    raise
                self._give(conn, born)
                return result
            raise
        self._give(conn, born)
        return result
