import { createElement as h, useContext } from "react";
import { GuideAccessContext } from "../utils/guideContext.js";
import { resolveGuideSection } from "../utils/guideAccess.js";

const labelled = (label, value) => value ? h("p", null, h("strong", null, label + ": "), value) : null;
const items = (label, values, ordered = false) => values?.length ? h("div", { className: "guide-steps" },
  h("h4", null, label), h(ordered ? "ol" : "ul", null, values.map((value, index) => h("li", { key: index }, value)))) : null;

// Same body for screen, contextual disclosures and printable copy.
export function GuideSectionContent({ section }) {
  return h("div", { className: "guide-topic-content" },
    h("p", null, section.description),
    labelled("Before you begin", section.prerequisites),
    labelled("Where", section.path),
    items("Steps", section.steps, true),
    labelled("Expected result", section.outcome),
    items("Important", section.warnings),
    items("If something goes wrong", section.troubleshooting));
}

// Opening help must not leave the scoring/management screen or run any action.
// A missing/unauthorized section renders nothing, not a disabled help link.
export default function GuideHelp({ sectionId, label = "How to use" }) {
  const access = useContext(GuideAccessContext);
  const section = resolveGuideSection(access, sectionId);
  if (!section) return null;
  return h("details", { className: "guide-context-help" },
    h("summary", null, label),
    h("div", { className: "guide-context-body" },
      h("h3", null, section.title),
      h(GuideSectionContent, { section })));
}
