import { Inbox } from "lucide-react";

// One empty-state style for the whole app. `compact` is the single-line
// variant for dashboard queues and side panels, so an empty list doesn't
// take a full-height block.
export default function EmptyState({ title = "Nothing here yet", text = "No records match the current view.", action, icon: Icon = Inbox, compact = false }) {
  if (compact) {
    return (
      <div className="empty-state empty-state-compact" role="status">
        <div className="empty-icon"><Icon size={18} /></div>
        <div><h3>{title}</h3>{text && <p>{text}</p>}</div>
        {action}
      </div>
    );
  }
  return (
    <div className="empty-state" role="status">
      <div className="empty-icon"><Icon size={27} /></div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}
