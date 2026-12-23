import { BookOpen, ExternalLink, Search, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import Modal from "../components/Modal";
import PageHeader from "../components/PageHeader";

const articles = [
  { category: "Researcher", title: "Create a new agreement", text: "Start with Partner clearances: propose the partner and the collaboration. Once Linkages and the Director clear it, open it from your workspace and create the agreement. Accord 360 makes a Google Doc from the active template, and you draft it there with the partner before submitting it to Linkages." },
  { category: "Researcher", title: "Submit a quarterly progress update", text: "Open the agreement from your list and go to its Progress tab. Once the agreement is fully executed (or has expired while renewal is in progress), you can submit a quarter and notes there." },
  { category: "Linkages", title: "Review a draft and coordinate signing", text: "Drafts live in Google Docs, so nothing is uploaded while an agreement is being reviewed. Open the agreement, read and comment in the Google Doc, then use the buttons at the top: return it to the Researcher or send it to the Director. After Legal approves it, start signing, download the signing copy from the Documents tab, and upload the signed scan there when it is back." },
  { category: "Linkages", title: "Manage the agreement templates", text: "Go to Templates, choose the agreement title, paste the link to its Google Doc and click Add template. Share the Doc with the Accord 360 service account as Editor first. Then activate it. Only one template for each title is active at a time. Progress Report templates are Google Sheets." },
  { category: "Researcher", title: "Add the agreement committee", text: "When Linkages uploads the final signed copy, you are asked for the committee members. Open the agreement and enter each person's name and email, or paste a list from an email, Word or Excel. It stays under Needs your attention until you save it. You can change the members later on the Overview tab. Nothing is sent to them." },
  { category: "Legal", title: "Review a draft", text: "Open the agreement from your Review queue and click Open in Google Docs. Comment and suggest edits in the Doc itself. When you are done, either approve it for signing or return it to Linkages Admin with a note; the note appears in the agreement's Status history." },
  { category: "M&E", title: "Follow up agreements that are ending", text: "Six months before an agreement ends, its Researcher is asked whether it should be renewed, and the Director and M&E are told. The M&E dashboard's Expiry watch shows each one and its answer. Remind a Researcher who has not answered, or pass it to the Director if they cannot answer." },
  { category: "M&E", title: "Archive an agreement", text: "M&E archives an agreement once the Director has decided not to renew it and it has ended. It then appears under Ready to archive. Archived agreements stay in the records, read-only. Nothing is ever archived automatically." },
  { category: "Researcher", title: "Quarterly progress reports", text: "A signed agreement needs one progress report each quarter of the July–June financial year, due 30 days after the quarter ends. You are reminded two weeks before, and again if it is late. Open the agreement's Progress tab, update the Sheet, choose the quarter and submit." },
  { category: "M&E", title: "Overdue progress reports", text: "The M&E dashboard lists every quarterly report that is past its due date, with the agreement and Researcher, so you can follow it up." },
  { category: "Researcher", title: "Renew an agreement that is ending", text: "Six months before your agreement ends you are asked whether it should be renewed. Open the agreement, say why, and choose Yes or No. The Director decides." },
  { category: "Workflow", title: "How an agreement moves", text: "Draft generated → Linkages Admin review → Director of Linkages review → Legal review → Approved for signing → Awaiting signatures → Fully executed. Linkages can return a draft to the Researcher, and Legal can return it to Linkages Admin. A signed agreement later becomes Expired and is then renewed or archived. Each agreement's Workflow tab shows where it is and who acts next." },
  { category: "Access", title: "Role-specific workspaces", text: "Accord360 only shows the navigation, actions and records relevant to your role. Researchers see their own agreements; Linkages, Legal and M&E see the agreements their office works on. Legal's access to a Google Doc ends once the agreement is signed." }
];

export default function Help() {
  const [search, setSearch] = useState("");
  const [selectedArticle, setSelectedArticle] = useState(null);
  const filtered = useMemo(() => articles.filter((item) => [item.category, item.title, item.text].some((value) => value.toLowerCase().includes(search.toLowerCase()))), [search]);
  return <>
    <PageHeader eyebrow="Help and guidance" title="Accord360 Help Centre" description="Find workflow guidance, role explanations, reporting help and frequently asked questions." />
    <div className="help-grid">
      <section className="help-library"><div className="panel help-search"><Search size={20} /><input placeholder="Search help articles…" value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="help-card-grid">{filtered.map((item) => <article className="panel help-card" key={item.title}><span className="help-icon"><BookOpen /></span><small>{item.category}</small><h2>{item.title}</h2><p>{item.text}</p><button className="text-link" onClick={() => setSelectedArticle(item)}>Read guidance <ExternalLink size={15} /></button></article>)}</div><section className="panel support-banner"><ShieldAlert /><div><h2>Need case-specific assistance?</h2><p>Escalate workflow or access questions to the Directorate of Linkages. Legal interpretation must remain with the University Legal Office.</p></div></section></section>
    </div>
    <Modal open={Boolean(selectedArticle)} onClose={() => setSelectedArticle(null)} title={selectedArticle?.title || "Help guidance"} description={selectedArticle?.category || "Accord360 Help Centre"} footer={<button className="primary-button" onClick={() => setSelectedArticle(null)}>Close</button>}>
      <p className="long-copy">{selectedArticle?.text}</p>
      <div className="form-alert info">This guidance describes the Accord360 workflow. Record-specific permissions and decisions remain controlled by the responsible JKUAT office.</div>
    </Modal>
  </>;
}