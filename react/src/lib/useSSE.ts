import { useEffect, useRef, useState } from 'react';
import type { AlertEvent } from '../types';

// Created based on https://shaxadd.medium.com/effortless-real-time-updates-in-react-with-server-sent-events-a-step-by-step-guide-using-node-js-52ecff6d828e
// Collects the alerts the server pushes on the stream at `url`, oldest first.
// Only connects while `enabled` is true, since the stream needs a signed-in user.
function useSSE(url: string, enabled: boolean) {
	const [alerts, setAlerts] = useState<{ id: number; alert: AlertEvent }[]>([]);
	const [sse_err, setErr] = useState<string | null>(null);
	const nextId = useRef(0);	// Gives each alert its own key, so dismissing one doesn't affect the others

	useEffect(() => {
		if (!enabled) return;

		// Connect
		const eventSource = new EventSource(url);

		// The server sends named events ("connected" and "alert"). onmessage only
		// receives unnamed events, so listen for "alert" by name.
		eventSource.addEventListener("alert", (event) => {
			try {
				const alert = JSON.parse(event.data) as AlertEvent;
				const id = nextId.current++;
				setAlerts((prev) => [...prev, { id, alert }]);
			} catch {
				console.log("Ignored an alert that wasn't valid JSON");
			}
		});

		// Handle errors. The browser reconnects by itself, so don't close the connection here.
		// It only gives up (CLOSED) when the server refuses the connection, e.g. after logout.
		eventSource.onopen = () => setErr(null);
		eventSource.onerror = () => {
			const msg = eventSource.readyState === EventSource.CLOSED
				? "Live alerts unavailable. Refresh the page to try again"
				: "Connection Lost. Attempting to reconnect";
			setErr(msg);
			console.log(msg);
		};

		// Unmount cleanup
		return () => eventSource.close();
	}, [url, enabled]);

	function dismissAlert(id: number) {
		setAlerts((prev) => prev.filter((item) => item.id !== id));
	}

	return { alerts, dismissAlert, sse_err };
}

export default useSSE;
