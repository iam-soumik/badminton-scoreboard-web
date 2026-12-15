import { useContext, useState } from "react";
import { GuideAccessContext } from "../utils/guideContext.js";
import { groupGuideSections, permittedGuideSections, searchGuide } from "../utils/guideAccess.js";
import { APP_BUILD, formatBuild } from "../utils/appVersion.js";
import { GuideSectionContent } from "../components/GuideHelp.js";

const categoryId = category => "guide-group-" + category.toLowerCase().replace(/[^a-z]+/g, "-");

export default function UserGuideScreen() {
  const access = useContext(GuideAccessContext);
  const [query, setQuery] = useState("");
  const permitted = permittedGuideSections(access);
  if (!access?.permissions.approved || !permitted.length) return null;
  const groups = groupGuideSections(searchGuide(access, query));
  const printGroups = groupGuideSections(permitted);
  const role = access.roles.map(value => value[0].toUpperCase() + value.slice(1)).join(" + ");
  const mode = access.mode ? access.mode[0].toUpperCase() + access.mode.slice(1) : "Not verified";
  const version = formatBuild(APP_BUILD);
  return <main className="user-guide" aria-label="User guide">
    <div className="guide-screen-only">
      <header className="guide-header">
        <div><h1>How to Use</h1><p>User Guide &amp; Ready Reckoner</p></div>
        <button type="button" className="guide-print-button" onClick={() => window.print()}>Print / Save as PDF</button>
      </header>
      <dl className="guide-facts">
        <div><dt>Account role</dt><dd>{role}</dd></div>
        <div><dt>Device mode</dt><dd>{mode}</dd></div>
        <div><dt>Application version</dt><dd>{version}</dd></div>
      </dl>
      <label className="guide-search">Search your guide
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Feature, button name or problem" />
      </label>
      <p className="guide-search-status" role="status">{query.trim() ? groups.length ? `${groups.reduce((n, group) => n + group.sections.length, 0)} matching topics` : "No guide topics match your search." : "Choose a topic to view the steps."}</p>
      {groups.length > 0 && <nav className="guide-nav" aria-label="Guide sections">{groups.map(({ category }) => <a key={category} href={"#" + categoryId(category)}>{category}</a>)}</nav>}
      {groups.map(({ category, sections }) => <section className="guide-group" key={category} id={categoryId(category)}>
        <h2>{category}</h2>
        {sections.map(section => <details className="guide-topic" id={"guide-" + section.id} key={section.id} open={Boolean(query.trim()) || category === "Quick Start"}>
          <summary>{section.title}</summary>
          <GuideSectionContent section={section} />
        </details>)}
      </section>)}
      <p className="guide-print-hint">Print includes all topics permitted for your current role and mode, even when searching.</p>
    </div>
    {/* Native print uses an expanded copy, not collapsed <details> elements.
        Role/mode changes re-filter both views before the next render. */}
    <div className="guide-print-only" aria-hidden="true">
      <h1>Nasibpur Brahminpara Badminton Tournament</h1>
      <h2>User Guide &amp; Ready Reckoner</h2>
      <p>Account role: {role} | Device mode: {mode} | Application: {version}</p>
      {printGroups.map(({ category, sections }) => <section key={category}>
        <h2>{category}</h2>
        {sections.map(section => <article key={section.id} className="guide-print-topic" data-topic-id={section.id}><h3>{section.title}</h3><GuideSectionContent section={section} /></article>)}
      </section>)}
    </div>
  </main>;
}
