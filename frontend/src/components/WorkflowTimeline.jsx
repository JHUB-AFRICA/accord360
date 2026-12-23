import { Check, CircleDot } from "lucide-react";
import { STOPPED_STATUSES, WORKFLOW_STATUSES, statusLabel, statusResponsible } from "../lib/workflow";
import EmptyState from "./EmptyState.jsx";

const FINAL_STATUSES = new Set(["fully_executed", "archived"]);

export default function WorkflowTimeline({ agreement, compact = false }) {
  if (STOPPED_STATUSES.includes(agreement.status)) {
    return <EmptyState compact title={statusLabel(agreement.status)} text="This agreement will not go ahead; its record and history are kept." />;
  }
  // "Returned to Researcher" is a side branch, not a step every agreement
  // passes through, so it only appears while it is the current status.
  const statuses = WORKFLOW_STATUSES.filter((status) => status !== "returned_to_researcher" || agreement.status === "returned_to_researcher");
  const currentIndex = Math.max(0, statuses.indexOf(agreement.status));
  return (
    <div className={`workflow-timeline ${compact ? "workflow-compact" : ""}`}>
      {statuses.map((status, index) => {
        // A finished agreement's last step is done, not "in progress".
        const state = index < currentIndex || (index === currentIndex && FINAL_STATUSES.has(status)) ? "completed" : index === currentIndex ? "active" : "pending";
        return (
          <div className={`workflow-stage workflow-${state}`} key={status}>
            <div className="workflow-marker">{state === "completed" ? <Check size={14} /> : state === "active" ? <CircleDot size={14} /> : index + 1}</div>
            <div className="workflow-stage-copy">
              <div><strong>{statusLabel(status)}</strong></div>
              {!compact && <span>{statusResponsible(status)}</span>}
              {!compact && <small>{state === "active" ? "Current step" : state === "completed" ? "Done" : "Not started"}</small>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
