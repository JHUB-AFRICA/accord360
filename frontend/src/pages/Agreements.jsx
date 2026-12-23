import { Download, Filter, Plus, Search, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import DataTable from "../components/DataTable.jsx";
import ErrorState from "../components/ErrorState.jsx";
import LoadingState from "../components/LoadingState.jsx";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import RenewalTag from "../components/RenewalTag.jsx";
import Toast from "../components/Toast.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { exportAgreementsCsv, listAgreements, listReferenceData, listResearchers } from "../lib/backend.js";
import { canCreateAgreement } from "../lib/roles.js";
import { financialYearLabel, recentFinancialYears } from "../lib/financialYear.js";
import { formatDate, humanize } from "../lib/format.js";
const agreementStatuses = ["draft_generated", "linkages_admin_review", "director_linkages_review", "legal_review", "returned_to_researcher", "approved_for_signing", "awaiting_signatures", "fully_executed", "expired", "archived", "withdrawn", "closed"];
const agreementTypes = ["MoU", "CRA", "CA", "Other"];

function useQueryFilters() {
  const location = useLocation();
  return useMemo(() => {
    const params = new URLSearchParams(location.search);
    return {
      search: params.get("search") || "",
      status: params.get("status") || "",
      agreement_instrument: params.get("agreement_instrument") || params.get("agreement_type") || params.get("type") || "",
      partnership_category: params.get("partnership_category") || "",
      partner_type: params.get("partner_type") || "",
      country_code: params.get("country_code") || "",
      region: params.get("region") || "",
      department: params.get("department") || "",
      partner_id: params.get("partner_id") || "",
      expiry_from: params.get("expiry_from") || "",
      expiry_to: params.get("expiry_to") || "",
      risk: params.get("risk") || "",
      researcher_id: params.get("researcher_id") || "",
      financial_year: params.get("financial_year") || ""
    };
  }, [location.search]);
}

export default function Agreements() {
  const { user } = useAuth();
  const initialFilters = useQueryFilters();
  const [filters, setFilters] = useState(initialFilters);
  const [records, setRecords] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showFilters, setShowFilters] = useState(Boolean(initialFilters.researcher_id || initialFilters.financial_year));
  const [partnerTypes, setPartnerTypes] = useState([]);
  const [countries, setCountries] = useState([]);
  const [schools, setSchools] = useState([]);
  const [researchers, setResearchers] = useState([]);
  // Linkages and M&E keep the records, so they can look up any researcher.
  const canFilterResearchers = ["linkages_admin", "director_linkages", "me"].includes(user.role);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => setFilters(initialFilters), [initialFilters]);
  useEffect(() => {
    Promise.all([listReferenceData("partner_type"), listReferenceData("partner_country"), listReferenceData("school")])
      .then(([types, countryList, schoolList]) => { setPartnerTypes(types); setCountries(countryList); setSchools(schoolList.map((item) => item.label)); })
      .catch(() => { /* Register data remains usable if optional filter lists are unavailable. */ });
    if (canFilterResearchers) listResearchers({ includeInactive: true }).then(setResearchers).catch(() => setResearchers([]));
  }, [canFilterResearchers]);

  const load = useCallback(() => {
    setError("");
    const { risk, ...backendFilters } = filters;
    listAgreements(backendFilters)
      .then((items) => setRecords(risk ? items.filter((item) => item.risk === risk) : items))
      .catch((requestError) => setError(requestError.message));
  }, [filters]);

  useEffect(() => {
    const timeout = setTimeout(load, 180);
    return () => clearTimeout(timeout);
  }, [load]);

  function updateFilter(key, value) {
    const next = { ...filters, [key]: value };
    setFilters(next);
    const params = new URLSearchParams();
    Object.entries(next).forEach(([filterKey, filterValue]) => { if (filterValue) params.set(filterKey, filterValue); });
    navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
  }

  function clearFilters() {
    setFilters({ search: "", status: "", partnership_category: "", agreement_instrument: "", partner_type: "", country_code: "", region: "", department: "", partner_id: "", expiry_from: "", expiry_to: "", risk: "", researcher_id: "", financial_year: "" });
    navigate(location.pathname, { replace: true });
  }

  async function exportAgreements() {
    setError("");
    try {
      await exportAgreementsCsv({
        status: filters.status,
        partnership_category: filters.partnership_category,
        agreement_instrument: filters.agreement_instrument,
        partner_type: filters.partner_type,
        country_code: filters.country_code,
        region: filters.region,
        department: filters.department,
        researcher_id: filters.researcher_id,
        financial_year: filters.financial_year
      });
      setMessage("Agreement register downloaded.");
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  const columns = useMemo(() => [
    { key: "title", label: "Agreement", render: (item) => <div className="stacked-cell"><strong>{item.title}</strong><span>{item.reference}</span><RenewalTag record={item} /></div> },
    { key: "partner_name", label: "Partner", render: (item) => <div className="stacked-cell"><strong>{item.partner_name}</strong><span>{item.partner_type_label} · {item.partner_region || item.partner_country}</span></div> },
    { key: "agreement_type", label: "Type", render: (item) => <StatusBadge tone="blue">{item.agreement_type}</StatusBadge> },
    { key: "partnership_category", label: "Partner category", render: (item) => item.partnership_category || "Unclassified" },
    { key: "status", label: "Status", render: (item) => <StatusBadge status={item.status} /> },
    { key: "risk", label: "Risk", render: (item) => <StatusBadge status={item.risk} risk /> },
    { key: "updated_at", label: "Updated", render: (item) => formatDate(item.updated_at) }
  ], []);

  return (
    <>
      <Toast message={message} onClose={() => setMessage("")} />
      <Toast message={error} type="error" onClose={() => setError("")} />
      <PageHeader
        eyebrow="Agreement portfolio"
        title="Agreement register"
        description="Search and filter every agreement you have access to."
        actions={<>{canCreateAgreement(user.role) && <Link className="primary-button" to="/agreements/new"><Plus size={17} /> Create request</Link>}<button className="secondary-button" onClick={exportAgreements}><Download size={17} /> Export CSV</button></>}
      />

      <section className="panel filter-panel">
        <div className="search-field"><Search size={18} /><input aria-label="Search agreements" placeholder="Search reference, title or partner…" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} /></div>
        <button className="secondary-button filter-toggle" onClick={() => setShowFilters((value) => !value)} aria-expanded={showFilters}><Filter size={17} /> Filters</button>
        <div className={`filter-controls ${showFilters ? "filter-controls-open" : ""}`}>
          <select aria-label="Filter by agreement type" value={filters.agreement_instrument} onChange={(event) => updateFilter("agreement_instrument", event.target.value)}><option value="">All agreement types</option>{agreementTypes.map((type) => <option key={type}>{type}</option>)}</select>
          <select aria-label="Filter by partner type" value={filters.partner_type} onChange={(event) => updateFilter("partner_type", event.target.value)}><option value="">All partner types</option>{partnerTypes.map((type) => <option value={type.label} key={type.code}>{type.label}</option>)}</select>
          <select aria-label="Filter by country" value={filters.country_code} onChange={(event) => updateFilter("country_code", event.target.value)}><option value="">All countries</option>{countries.map((country) => <option value={country.code} key={country.code}>{country.label}</option>)}</select>
          <select aria-label="Filter by region" value={filters.region} onChange={(event) => updateFilter("region", event.target.value)}><option value="">All regions</option>{[...new Set(countries.map((country) => String(country.value || "").split("|")[0]).filter(Boolean))].sort().map((region) => <option value={region} key={region}>{region}</option>)}</select>
          <select aria-label="Filter by status" value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}><option value="">All statuses</option>{agreementStatuses.map((status) => <option value={status} key={status}>{humanize(status)}</option>)}</select>
          <select aria-label="Filter by college" value={filters.department} onChange={(event) => updateFilter("department", event.target.value)}><option value="">All colleges</option>{[...new Set([...schools, filters.department, ...(records || []).map((item) => item.department)].filter(Boolean))].map((name) => <option key={name}>{name}</option>)}</select>
          <select aria-label="Filter by risk" value={filters.risk} onChange={(event) => updateFilter("risk", event.target.value)}><option value="">All risk levels</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select>
          {canFilterResearchers && <select aria-label="Filter by researcher" value={filters.researcher_id} onChange={(event) => updateFilter("researcher_id", event.target.value)}><option value="">All researchers</option>{researchers.map((person) => <option key={person.id} value={person.id}>{person.full_name}{person.is_active ? "" : " (left)"}</option>)}</select>}
          <select aria-label="Filter by financial year" value={filters.financial_year} onChange={(event) => updateFilter("financial_year", event.target.value)}><option value="">All financial years</option>{recentFinancialYears().map((year) => <option key={year} value={year}>Financial year {financialYearLabel(year)}</option>)}</select>
          <button className="text-button" onClick={clearFilters}><SlidersHorizontal size={15} /> Clear filters</button>
        </div>
      </section>

      <section className="panel data-panel">
        <div className="panel-head"><div><h2>Records</h2><p>{records ? `${records.length} record${records.length === 1 ? "" : "s"} in the current view` : "Loading records"}</p></div></div>
        {error && !records ? <ErrorState message={error} onRetry={load} /> : !records ? <LoadingState label="Loading agreement register" /> : <DataTable columns={columns} rows={records} onRowClick={(item) => navigate(`/agreements/${item.id}`)} emptyTitle="No agreements match these filters" emptyText="Adjust the filters or create a new request if your role permits it." />}
      </section>
    </>
  );
}
