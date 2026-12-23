import { useState } from "react";
import { isIndustry } from "../lib/partnerTypes.js";
import FormField from "./FormField.jsx";

// Partner type and, for an industry partner, which industry: pick one from
// the list, or choose Other and type it.
export default function PartnerTypeFields({ label = "Partner type", placeholder, required, types, domains, type, domain, onChange }) {
  const listed = domains.some((item) => item.label === domain);
  const [other, setOther] = useState(false);
  const typing = other || (Boolean(domain) && !listed);
  const retired = type && !types.some((item) => item.label === type);

  function chooseDomain(value) {
    setOther(value === "Other");
    onChange({ type, domain: value === "Other" ? "" : value });
  }

  return <>
    <FormField label={label} required={required}>
      <select value={type} onChange={(event) => { setOther(false); onChange({ type: event.target.value, domain: "" }); }}>
        {placeholder && <option value="">{placeholder}</option>}
        {retired && <option value={type}>{type} (no longer used)</option>}
        {types.map((item) => <option value={item.label} key={item.code}>{item.label}</option>)}
      </select>
    </FormField>
    {isIndustry(type) && <FormField label="Which industry?" required>
      <select value={typing ? "Other" : domain} onChange={(event) => chooseDomain(event.target.value)}>
        <option value="">Choose the industry…</option>
        {domains.map((item) => <option value={item.label} key={item.code}>{item.label}</option>)}
        <option value="Other">Other</option>
      </select>
      {typing && <input className="inline-input" aria-label="Name of the industry" value={domain} maxLength="120" onChange={(event) => { setOther(true); onChange({ type, domain: event.target.value }); }} placeholder="Type the industry, e.g. Aerospace" />}
    </FormField>}
  </>;
}
