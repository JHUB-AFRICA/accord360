import { Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { listAgreements, listResearchers } from "../lib/backend.js";

const IN_FORCE = new Set(["fully_executed"]);
const ENDED = new Set(["expired", "archived"]);
const STOPPED = new Set(["withdrawn", "closed"]);

// What each researcher has worked on: one row per researcher, including those
// who have left JKUAT, because their agreements stay on record.
export default function Researchers() {
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  const load = useCallback(() => {
    setError("");
    Promise.all([listResearchers({ includeInactive: true }), listAgreements()])
      .then(([researchers, agreements]) => {
        const byResearcher = new Map(researchers.map((person) => [person.id, { ...person, agreements: [] }]));
        agreements.forEach((item) => {
          if (!item.researcher_id) return;
          if (!byResearcher.has(item.researcher_id)) byResearcher.set(item.researcher_id, { id: item.researcher_id, full_name: item.researcher_name, email: "", department: "", is_active: false, agreements: [] });
          byResearcher.get(item.researcher_id).agreements.push(item);
        });
        setRows([...byResearcher.values()].map((person) => {
          const count = (set) => person.agreements.filter((item) => set.has(item.status)).length;
          const inForce = count(IN_FORCE);
          const ended = count(ENDED);
          const stopped = count(STOPPED);
          return { ...person, total: person.agreements.length, inForce, ended, stopped, inProgress: person.agreements.length - inForce - ended - stopped, schools: [...new Set(person.agreements.map((item) => item.department).filter(Boolean))] };
        }).sort((a, b) => b.total - a.total || a.full_name.localeCompare(b.full_name)));
      })
      .catch((requestError) => setError(requestError.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => (rows || []).filter((person) => {
    const query = search.trim().toLowerCase();
    return !query || [person.full_name, person.email, person.department, ...person.schools].some((value) => String(value || "").toLowerCase().includes(query));
  }), [rows, search]);

  const columns = useMemo(() => [
    { key: "full_name", label: "Researcher", render: (person) => <div className="stacked-cell"><strong>{person.full_name}</strong><span>{person.email || "No longer has an account"}</span></div> },
    { key: "department", label: "College", render: (person) => <span className="wrap-cell">{person.department || person.schools.join(", ") || "—"}</span> },
    { key: "total", label: "Agreements" },
    { key: "inForce", label: "In force" },
    { key: "inProgress", label: "In progress" },
    { key: "ended", label: "Expired or archived" },
    { key: "stopped", label: "Withdrawn or closed" },
    { key: "is_active", label: "Account", render: (person) => <StatusBadge tone={person.is_active ? "green" : "slate"}>{person.is_active ? "Active" : "Left"}</StatusBadge> }
  ], []);

  if (error && !rows) return <><PageHeader eyebrow="Records" title="Researchers" /><ErrorState message={error} onRetry={load} /></>;
  if (!rows) return <LoadingState label="Loading researchers" />;
  return <>
    <PageHeader eyebrow="Records" title="Researchers" description="Every researcher and the agreements they have worked on, including those who have left. Open a researcher to see their agreements." />
    <section className="panel filter-panel"><div className="search-field"><Search size={18} /><input aria-label="Search researchers" placeholder="Search name, email or college…" value={search} onChange={(event) => setSearch(event.target.value)} /></div></section>
    <section className="panel data-panel">
      <div className="panel-head"><div><h2>Researchers</h2><p>{filtered.length} researcher{filtered.length === 1 ? "" : "s"}</p></div></div>
      <DataTable columns={columns} rows={filtered} onRowClick={(person) => navigate(`/agreements?researcher_id=${person.id}`)} emptyTitle="No researchers yet" emptyText="Researchers appear here once they sign up or work on an agreement." />
    </section>
  </>;
}
