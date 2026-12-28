import { Fragment } from "react";

/** Rules text without its tags, for short previews. */
export const plain = html => String(html ?? "").replace(/<(h\d)[^>]*>.*?<\/\1>/gs, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim();

/** "5 Chakra", or "No cost" for a jutsu whose cost reads None. */
export const costText = d => { const t = d.system.cost?.text ?? ""; return /^none$/i.test(t) ? "No cost" : t; };

const KEEP = { P: "p", H1: "h3", H2: "h3", H3: "h3", H4: "h4", STRONG: "strong", B: "b", EM: "em", I: "em", UL: "ul", OL: "ol", LI: "li", ASIDE: "aside", TABLE: "table", THEAD: "thead", TBODY: "tbody", TR: "tr", TH: "th", TD: "td", BR: "br" };
const walk = (node, key) => {
  if ( node.nodeType === 3 ) return node.textContent;
  if ( node.nodeType !== 1 || ["SCRIPT", "STYLE"].includes(node.tagName) ) return null;
  const Tag = KEEP[node.tagName], kids = [...node.childNodes].map(walk);
  if ( Tag === "br" ) return <br key={key} />;
  return Tag ? <Tag key={key}>{kids}</Tag> : <Fragment key={key}>{kids}</Fragment>;
};
/** Rules text as elements. Only plain formatting tags are kept, and no attributes. */
export const RulesText = ({ html }) => <div className="rules">{[...new DOMParser().parseFromString(String(html ?? ""), "text/html").body.childNodes].map(walk)}</div>;
