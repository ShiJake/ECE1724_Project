// Pop-ups for the gain/loss alerts pushed by the server. Each one stays until dismissed.

import { FiAlertCircle } from "react-icons/fi";
import type { AlertEvent } from "../types";
import { alertIconClass } from "../lib/ui";
import { Button } from "./ui/button";

type AlertPopupsProps = {
	alerts: { id: number; alert: AlertEvent }[];
	onDismiss: (id: number) => void;
}

function describeAlert(alert: AlertEvent) {
	const direction = alert.changePct >= 0 ? "up" : "down";
	return `${alert.ticker} reached your ${alert.type} alert: ${direction} ${Math.abs(alert.changePct).toFixed(2)}% from your purchase price, now $${alert.currentPrice.toFixed(2)}`;
}

export default function AlertPopups({ alerts, onDismiss }: AlertPopupsProps) {
	if (alerts.length === 0) return null;

	return (
		// Top right on wide screens, full width on phones
		<div className="fixed top-4 inset-x-4 sm:left-auto sm:w-96 z-50 space-y-2">
			{alerts.map(({ id, alert }) => (
				<div key={id} role="alert" className="flex items-start gap-3 p-3 border-4 rounded-xl shadow-lg border-amber-600 bg-amber-100 text-cyan-950">
					<FiAlertCircle className={`${alertIconClass} shrink-0 mt-0.5`} />
					<p className="flex-1 text-left">{describeAlert(alert)}</p>
					<Button
						type="button"
						aria-label="Dismiss alert"
						onClick={() => onDismiss(id)}
						className="w-7 h-7 border-2 text-white bg-red-700 hover:text-red-400 hover:bg-cyan-950 hover:border-red-600"
					>
						X
					</Button>
				</div>
			))}
		</div>
	);
}
