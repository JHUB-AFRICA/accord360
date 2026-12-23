import { AlertCircle, ArrowRight, BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listNotifications } from "../lib/backend.js";
import { formatDateTime } from "../lib/format.js";

const SHOWN = 5;

// "Needs your attention": the things this person still has to do, newest
// first. Each one opens the agreement; it leaves the strip once it is done.
// Plain updates stay in the notification bell.
export default function AttentionStrip() {
  const [items, setItems] = useState(null);

  useEffect(() => {
    let live = true;
    listNotifications({ openTasks: true, limit: 50 })
      .then((result) => { if (live) setItems(result.items.filter((item) => item.requires_action && !item.resolved_at)); })
      .catch(() => { if (live) setItems([]); });
    return () => { live = false; };
  }, []);

  if (!items?.length) return null;
  return (
    <section className="panel attention-strip" aria-label="Needs your attention">
      <div className="attention-head">
        <h2><BellRing size={17} /> Needs your attention <span className="queue-count">{items.length >= 50 ? "50+" : items.length}</span></h2>
        {items.length > SHOWN && <Link className="text-link" to="/notifications">See all <ArrowRight size={15} /></Link>}
      </div>
      <ul>
        {items.slice(0, SHOWN).map((item) => (
          <li key={item.id}>
            <Link to={item.action_url} className={`attention-item ${item.severity}`}>
              <AlertCircle size={17} />
              <div><strong>{item.title}</strong><span>{item.message}</span></div>
              <small>{formatDateTime(item.created_at)}</small>
              <ArrowRight size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
