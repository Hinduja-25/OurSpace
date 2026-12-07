// Starter templates. Each is a diagram spec (see builder.js), so inserting
// one creates ordinary elements that can be edited like anything else.

const chain = (...keys) => keys.slice(1).map((to, i) => ({ from: keys[i], to }));

const flowchart = {
  layout: { type: "layered", direction: "TB" },
  nodes: [
    { key: "start", label: "Start", shape: "ellipse", color: "green" },
    { key: "request", label: "Receive request", color: "blue" },
    { key: "valid", label: "Is it complete?", shape: "diamond", color: "yellow" },
    { key: "process", label: "Process request", color: "blue" },
    { key: "fix", label: "Ask for missing details", color: "orange" },
    { key: "notify", label: "Notify the customer", color: "blue" },
    { key: "end", label: "End", shape: "ellipse", color: "red" },
  ],
  edges: [
    ...chain("start", "request", "valid"),
    { from: "valid", to: "process", label: "Yes" },
    { from: "valid", to: "fix", label: "No" },
    { from: "fix", to: "request", dashed: true },
    ...chain("process", "notify", "end"),
  ],
};

const mindMap = {
  layout: { type: "radial", root: "root" },
  nodes: [
    { key: "root", label: "New product", shape: "ellipse", color: "purple", fontSize: 20, bold: true },
    { key: "goals", label: "Goals", color: "blue", bold: true },
    { key: "g1", label: "Grow sign-ups", color: "blue" },
    { key: "g2", label: "Reduce churn", color: "blue" },
    { key: "users", label: "Audience", color: "green", bold: true },
    { key: "u1", label: "Students", color: "green" },
    { key: "u2", label: "Remote teams", color: "green" },
    { key: "features", label: "Features", color: "orange", bold: true },
    { key: "f1", label: "Real-time editing", color: "orange" },
    { key: "f2", label: "AI assistant", color: "orange" },
    { key: "risks", label: "Risks", color: "red", bold: true },
    { key: "r1", label: "Competition", color: "red" },
    { key: "r2", label: "Hosting costs", color: "red" },
  ],
  edges: [
    { from: "root", to: "goals", arrow: false },
    { from: "goals", to: "g1", arrow: false },
    { from: "goals", to: "g2", arrow: false },
    { from: "root", to: "users", arrow: false },
    { from: "users", to: "u1", arrow: false },
    { from: "users", to: "u2", arrow: false },
    { from: "root", to: "features", arrow: false },
    { from: "features", to: "f1", arrow: false },
    { from: "features", to: "f2", arrow: false },
    { from: "root", to: "risks", arrow: false },
    { from: "risks", to: "r1", arrow: false },
    { from: "risks", to: "r2", arrow: false },
  ],
};

const decisionTree = {
  layout: { type: "layered", direction: "TB" },
  nodes: [
    { key: "q1", label: "Build it in-house?", shape: "diamond", color: "yellow", bold: true },
    { key: "q2", label: "Do we have the skills?", shape: "diamond", color: "yellow" },
    { key: "q3", label: "Budget over $50k?", shape: "diamond", color: "yellow" },
    { key: "a1", label: "Build it ourselves", color: "green" },
    { key: "a2", label: "Hire a partner", color: "blue" },
    { key: "a3", label: "Buy an existing tool", color: "blue" },
    { key: "a4", label: "Use a free tool", color: "gray" },
  ],
  edges: [
    { from: "q1", to: "q2", label: "Yes" },
    { from: "q1", to: "q3", label: "No" },
    { from: "q2", to: "a1", label: "Yes" },
    { from: "q2", to: "a2", label: "No" },
    { from: "q3", to: "a3", label: "Yes" },
    { from: "q3", to: "a4", label: "No" },
  ],
};

const architecture = {
  layout: { type: "layered", direction: "LR" },
  nodes: [
    { key: "web", label: "Web app", color: "blue" },
    { key: "mobile", label: "Mobile app", color: "blue" },
    { key: "gateway", label: "API gateway", color: "purple", bold: true },
    { key: "auth", label: "Auth service", color: "green" },
    { key: "boards", label: "Board service", color: "green" },
    { key: "ai", label: "AI service", color: "green" },
    { key: "db", label: "Database", shape: "ellipse", color: "orange" },
    { key: "cache", label: "Cache", shape: "ellipse", color: "orange" },
    { key: "llm", label: "LLM API", shape: "ellipse", color: "gray", dashed: true },
  ],
  edges: [
    { from: "web", to: "gateway" },
    { from: "mobile", to: "gateway" },
    { from: "gateway", to: "auth" },
    { from: "gateway", to: "boards" },
    { from: "gateway", to: "ai" },
    { from: "auth", to: "db" },
    { from: "boards", to: "db" },
    { from: "boards", to: "cache" },
    { from: "ai", to: "llm", dashed: true },
  ],
};

const RULE = "────────────";
const umlClass = (name, fields, methods) =>
  [name, RULE, ...fields, RULE, ...methods].join("\n");

const umlClassDiagram = {
  layout: { type: "layered", direction: "TB" },
  nodes: [
    {
      key: "user",
      label: umlClass("User", ["- id: string", "- name: string", "- email: string"], ["+ login(): Session"]),
      color: "blue",
      fontSize: 14,
    },
    {
      key: "board",
      label: umlClass("Board", ["- id: string", "- title: string"], ["+ rename(title): void", "+ share(user, role): void"]),
      color: "blue",
      fontSize: 14,
    },
    {
      key: "member",
      label: umlClass("Membership", ["- role: Role"], ["+ canEdit(): boolean"]),
      color: "teal",
      fontSize: 14,
    },
    {
      key: "element",
      label: umlClass("Element", ["- id: string", "- type: string", "- version: number"], ["+ move(x, y): void"]),
      color: "teal",
      fontSize: 14,
    },
  ],
  edges: [
    { from: "user", to: "board", label: "owns 0..*" },
    { from: "user", to: "member", label: "has" },
    { from: "board", to: "member", label: "1..*" },
    { from: "board", to: "element", label: "contains 0..*" },
  ],
};

const erd = {
  layout: { type: "layered", direction: "LR" },
  nodes: [
    { key: "users", label: "users\n────────\nPK id\nname\nemail", color: "blue", fontSize: 14 },
    { key: "boards", label: "boards\n────────\nPK id\nFK owner_id\ntitle", color: "blue", fontSize: 14 },
    { key: "members", label: "board_members\n────────\nFK board_id\nFK user_id\nrole", color: "purple", fontSize: 14 },
    { key: "elements", label: "elements\n────────\nPK id\nFK board_id\ntype\nversion", color: "purple", fontSize: 14 },
  ],
  edges: [
    { from: "users", to: "boards", label: "1 : n" },
    { from: "users", to: "members", label: "1 : n" },
    { from: "boards", to: "members", label: "1 : n" },
    { from: "boards", to: "elements", label: "1 : n" },
  ],
};

const orgChart = {
  layout: { type: "layered", direction: "TB" },
  nodes: [
    { key: "ceo", label: "CEO\nAlex Morgan", color: "purple", bold: true },
    { key: "cto", label: "CTO\nSam Lee", color: "blue" },
    { key: "cfo", label: "CFO\nRiya Patel", color: "green" },
    { key: "coo", label: "COO\nJordan Kim", color: "orange" },
    { key: "eng", label: "Engineering", color: "blue" },
    { key: "design", label: "Design", color: "blue" },
    { key: "finance", label: "Finance", color: "green" },
    { key: "ops", label: "Operations", color: "orange" },
    { key: "support", label: "Support", color: "orange" },
  ],
  edges: [
    { from: "ceo", to: "cto", arrow: false },
    { from: "ceo", to: "cfo", arrow: false },
    { from: "ceo", to: "coo", arrow: false },
    { from: "cto", to: "eng", arrow: false },
    { from: "cto", to: "design", arrow: false },
    { from: "cfo", to: "finance", arrow: false },
    { from: "coo", to: "ops", arrow: false },
    { from: "coo", to: "support", arrow: false },
  ],
};

const IDEAS = [
  ["Weekly demo day", "yellow"],
  ["Shared glossary", "pink"],
  ["Pair onboarding", "blue"],
  ["Async stand-ups", "green"],
  ["Office hours", "orange"],
  ["Team retros", "yellow"],
  ["Docs sprint", "pink"],
  ["Mentoring circles", "blue"],
];

const brainstorm = {
  layout: { type: "radial", root: "topic" },
  nodes: [
    { key: "topic", label: "How might we share knowledge better?", shape: "ellipse", color: "purple", bold: true, fontSize: 18 },
    ...IDEAS.map(([label, color], i) => ({ key: `idea${i}`, label, shape: "sticky", color })),
  ],
  edges: IDEAS.map((_, i) => ({ from: "topic", to: `idea${i}`, hidden: true })),
};

const kanban = {
  layout: { type: "sections", columns: 3, nodeColumns: 1 },
  sections: [
    { key: "todo", title: "To do", color: "gray" },
    { key: "doing", title: "In progress", color: "blue" },
    { key: "done", title: "Done", color: "green" },
  ],
  nodes: [
    { key: "t1", label: "Write user stories", shape: "sticky", color: "yellow", section: "todo" },
    { key: "t2", label: "Design the dashboard", shape: "sticky", color: "yellow", section: "todo" },
    { key: "t3", label: "Plan the launch", shape: "sticky", color: "yellow", section: "todo" },
    { key: "d1", label: "Build the API", shape: "sticky", color: "blue", section: "doing" },
    { key: "d2", label: "Set up CI", shape: "sticky", color: "blue", section: "doing" },
    { key: "x1", label: "Pick the tech stack", shape: "sticky", color: "green", section: "done" },
  ],
  edges: [],
};

const swot = {
  layout: { type: "sections", columns: 2, nodeColumns: 2 },
  sections: [
    { key: "s", title: "Strengths", color: "green" },
    { key: "w", title: "Weaknesses", color: "red" },
    { key: "o", title: "Opportunities", color: "blue" },
    { key: "t", title: "Threats", color: "orange" },
  ],
  nodes: [
    { key: "s1", label: "Loyal customers", shape: "sticky", color: "green", section: "s" },
    { key: "s2", label: "Fast release cycle", shape: "sticky", color: "green", section: "s" },
    { key: "w1", label: "Small sales team", shape: "sticky", color: "pink", section: "w" },
    { key: "w2", label: "Limited budget", shape: "sticky", color: "pink", section: "w" },
    { key: "o1", label: "New markets abroad", shape: "sticky", color: "blue", section: "o" },
    { key: "o2", label: "Partnerships", shape: "sticky", color: "blue", section: "o" },
    { key: "t1", label: "New competitors", shape: "sticky", color: "orange", section: "t" },
    { key: "t2", label: "Rising costs", shape: "sticky", color: "orange", section: "t" },
  ],
  edges: [],
};

export const TEMPLATES = Object.freeze([
  { id: "flowchart", name: "Flowchart", description: "Steps and decisions in a process", spec: flowchart },
  { id: "mind-map", name: "Mind map", description: "Branch out from a central idea", spec: mindMap },
  { id: "decision-tree", name: "Decision tree", description: "Questions that lead to outcomes", spec: decisionTree },
  { id: "architecture", name: "System architecture", description: "Clients, services and data stores", spec: architecture },
  { id: "uml-class", name: "UML class diagram", description: "Classes, fields, methods and relations", spec: umlClassDiagram },
  { id: "erd", name: "Entity relationship", description: "Tables, keys and relationships", spec: erd },
  { id: "org-chart", name: "Org chart", description: "Teams and reporting lines", spec: orgChart },
  { id: "brainstorm", name: "Brainstorm", description: "Sticky-note ideas around a question", spec: brainstorm },
  { id: "kanban", name: "Kanban board", description: "To do, in progress and done", spec: kanban },
  { id: "swot", name: "SWOT analysis", description: "Strengths, weaknesses, opportunities, threats", spec: swot },
]);

export const getTemplate = (id) => TEMPLATES.find((t) => t.id === id) ?? null;
