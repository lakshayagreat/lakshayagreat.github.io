// A small Kubernetes-style simulation. Nothing here talks to a real cluster:
// a reconcile loop keeps the running pods equal to the wanted state.
const $ = (id) => document.getElementById(id);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const svg = $("cluster");
const NS = "http://www.w3.org/2000/svg";

/* ---------- drawing ---------- */
const UNIT = 40;
const project = (x, y, z = 0) => [(x - y) * 0.866 * UNIT, (x + y) * 0.5 * UNIT - z * UNIT];
const points = (list) => list.map((p) => project(...p).map((n) => n.toFixed(1)).join()).join(" ");

function add(parent, tag, attributes) {
  const el = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
  parent.append(el);
  return el;
}

// A box from its corner, its size and three colours: top, left side, right side.
function box(parent, [x, y, z], [w, d, h], [top, left, right]) {
  const X = x + w, Y = y + d, Z = z + h;
  add(parent, "polygon", { points: points([[x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z]]), fill: left });
  add(parent, "polygon", { points: points([[X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]]), fill: right });
  add(parent, "polygon", { points: points([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]]), fill: top });
}

const PLATE = ["#232938", "#171b26", "#10131b"];
const COLOURS = [
  ["#f3cd84", "#d19a3a", "#9a6d20"],
  ["#a9d6ff", "#5a9fdd", "#356fa5"],
  ["#ffb39c", "#e07a5c", "#a64f37"],
];
const SIZE = 3.25, GAP = 0.8, STEP = SIZE + GAP;
const plates = [
  { x: 0, y: 0 },
  { x: STEP, y: 0, label: "node-1", side: "right" },
  { x: 0, y: STEP, label: "node-2" },
  { x: STEP, y: STEP, label: "node-3" },
];
const floor = add(svg, "g", {});
const podLayer = add(svg, "g", {});
const dotLayer = add(svg, "g", {});

for (const plate of plates) {
  box(floor, [plate.x, plate.y, 0], [SIZE, SIZE, 0.32], PLATE);
  if (!plate.label) continue;
  // The name lies flat along the front edge that no other node hides.
  const right = plate.side === "right";
  const [tx, ty] = right ? project(plate.x + SIZE - 0.14, plate.y + SIZE - 0.2, 0.32) : project(plate.x + 0.2, plate.y + SIZE - 0.14, 0.32);
  const text = add(floor, "text", { transform: `matrix(.866 ${right ? "-.5 .866" : ".5 -.866"} .5 ${tx} ${ty})` });
  text.textContent = plate.label;
}
box(floor, [0.75, 0.6, 0.32], [1.5, 1.5, 0.35], ["#dfe3ec", "#a7adbb", "#757c8c"]);
box(floor, [1, 0.85, 0.67], [1, 1, 0.9], ["#fff", "#c5cad6", "#8d94a4"]);
const SOURCE = [1.5, 1.35, 1.6];
const [lx, ly] = project(1.5, 1.35, 2.35);
add(floor, "text", { x: lx, y: ly, "text-anchor": "middle" }).textContent = "load balancer";

// Pods fill the nodes evenly: one per node, then the next round.
const slots = [];
for (const [a, b] of [[1, 1], [0, 0], [1, 0], [0, 1]]) {
  for (const plate of plates.slice(1)) slots.push([plate.x + 0.32 + a * 1.32, plate.y + 0.2 + b * 1.32]);
}

/* ---------- cluster state ---------- */
const MAX = slots.length - 1; // one free slot lets a rolling update start
const want = { replicas: 6, version: 1 };
let pods = [];
let served = 0, failed = 0, updating = false;

const randomId = () => Array.from({ length: 5 }, () => "bcdfghjklmnpqrstvwxz2456789"[Math.floor(Math.random() * 27)]).join("");
const alive = () => pods.filter((p) => p.phase !== "stopping");
const ready = () => pods.filter((p) => p.phase === "ready");

function startPod(instant = false) {
  const slot = slots.findIndex((_, i) => !pods.some((p) => p.slot === i));
  if (slot < 0) return;
  const pod = { name: `app-v${want.version}-${randomId()}`, slot, version: want.version, phase: instant ? "ready" : "starting", since: performance.now() };
  pod.el = document.createElementNS(NS, "g");
  pod.el.setAttribute("class", instant ? "pod" : "pod new");
  const [x, y] = slots[slot];
  box(pod.el, [x, y, 0.32], [1, 1, 0.9], COLOURS[(pod.version - 1) % COLOURS.length]);
  pod.depth = x + y;
  pod.top = [x + 0.5, y + 0.5, 1.22];
  add(pod.el, "title", {}).textContent = `${pod.name} (tap to delete)`;
  pod.el.addEventListener("click", () => execute(`kubectl delete pod ${pod.name}`));
  pods.push(pod);
  // Boxes nearer to the viewer are drawn later.
  const behind = pods.filter((p) => p !== pod && p.depth > pod.depth).sort((p, q) => p.depth - q.depth)[0];
  podLayer.insertBefore(pod.el, behind ? behind.el : null);
  if (!instant) requestAnimationFrame(() => requestAnimationFrame(() => pod.el.setAttribute("class", "pod starting")));
}

function stopPod(pod) {
  pod.phase = "stopping";
  pod.el.setAttribute("class", "pod stopping");
  setTimeout(() => { pod.el.remove(); pods = pods.filter((p) => p !== pod); }, 450);
}

function showStats() {
  $("s-version").textContent = `v${want.version}`;
  $("s-ready").textContent = `${ready().length}/${want.replicas}`;
  $("s-served").textContent = served;
  $("s-failed").textContent = failed;
}

function reconcile() {
  for (const pod of pods) {
    if (pod.phase === "starting" && performance.now() - pod.since > 850) {
      pod.phase = "ready";
      pod.el.setAttribute("class", "pod");
    }
  }
  const old = alive().filter((p) => p.version !== want.version);
  const count = alive().length;
  if (count < want.replicas) startPod();
  else if (old.length) {
    // Rolling update: add one new pod, and remove an old one only when enough are ready.
    if (ready().length > want.replicas) stopPod(old[0]);
    else if (count <= want.replicas) startPod();
  } else if (count > want.replicas) stopPod(alive().at(-1));
  else if (updating && ready().length === want.replicas) {
    updating = false;
    print(`Rollout of v${want.version} finished, with no failed requests`, "good");
  }
  showStats();
}

/* ---------- traffic ---------- */
let dots = [], lastDot = 0, visible = true, frame = 0;

function tick(now) {
  frame = requestAnimationFrame(tick);
  if (now - lastDot > 260) {
    lastDot = now;
    const targets = ready();
    if (targets.length) {
      const pod = targets[Math.floor(Math.random() * targets.length)];
      dots.push({ pod, from: project(...SOURCE), to: project(...pod.top), start: now, el: add(dotLayer, "circle", { r: 4, fill: "#fff" }) });
    }
  }
  dots = dots.filter((dot) => {
    const t = Math.min((now - dot.start) / 750, 1);
    dot.el.setAttribute("cx", dot.from[0] + (dot.to[0] - dot.from[0]) * t);
    dot.el.setAttribute("cy", dot.from[1] + (dot.to[1] - dot.from[1]) * t - Math.sin(t * Math.PI) * 46);
    if (t < 1) return true;
    dot.el.remove();
    // A request whose pod has gone is sent again to another pod.
    if (dot.pod.phase === "ready" || ready().length) served += 1; else failed += 1;
    $("s-served").textContent = served;
    return false;
  });
}

function setRunning() {
  cancelAnimationFrame(frame);
  if (!calm && visible && !document.hidden) frame = requestAnimationFrame(tick);
}
const watcher = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; setRunning(); });
watcher.observe(svg);
document.addEventListener("visibilitychange", setRunning);

/* ---------- terminals ---------- */
const about = {
  whoami: ["Lakshaya Sharma, Associate DevOps Engineer", "New Delhi, India"],
  projects: [
    "deskops: IT ticketing platform on Kubernetes (EKS)",
    "todo-app: CI/CD to AWS ECS Fargate",
    "velocity: website that checks and deploys itself",
    "weather-app: Django app with Docker and tests",
    "amplify-todo: serverless app with login",
  ],
  skills: ["AWS, Terraform, Docker, Kubernetes", "GitHub Actions, Jenkins", "Python, SQL, Linux, Git"],
  learning: ["Still learning: Prometheus, Grafana, Ansible, Argo CD, Helm"],
  experience: ["Associate DevOps Engineer, Solutionara, since Aug 2026", "Before that: internships in data, frontend and IoT"],
  contact: ["lakshaya.sharma.dev@gmail.com", "linkedin.com/in/lakshayasharma-devops", "github.com/lakshayagreat"],
};
const aliases = { "ls projects": "projects", ls: "projects", about: "whoami", email: "contact", play: "snake" };

// Connects a screen, a form and a row of buttons. run(command, typed) returns false for an unknown command.
function terminal(prefix, run, buttons) {
  const screenEl = $(`${prefix}screen`);
  const input = $(`${prefix}command`);

  function print(text, className) {
    const line = document.createElement("p");
    line.textContent = text;
    if (className) line.className = className;
    screenEl.append(line);
    while (screenEl.children.length > 120) screenEl.firstElementChild.remove();
    screenEl.scrollTop = screenEl.scrollHeight;
  }

  function execute(text) {
    const typed = text.trim().slice(0, 100);
    if (!typed) return;
    const command = aliases[typed.toLowerCase()] || typed.toLowerCase();
    if (command === "clear") return screenEl.replaceChildren();
    print(typed, "cmd");
    if (Object.hasOwn(about, command)) about[command].forEach((line) => print(line));
    else if (run(command, print) === false) print(`${typed}: command not found. Try help.`);
  }

  for (const [label, action] of buttons) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => execute(typeof action === "function" ? action() : action));
    $(`${prefix}keys`).append(button);
  }
  $(`${prefix}prompt`).addEventListener("submit", (event) => {
    event.preventDefault();
    execute(input.value);
    input.value = "";
  });
  return { print, execute };
}

/* cluster terminal */
function deploy(print) {
  if (updating) return print("A rollout is already running. Give it a few seconds.");
  want.version += 1;
  updating = true;
  print("Image built, scanned and pushed", "good");
  print(`Rolling update to v${want.version} started: one pod at a time`);
}

function deletePod(name, print) {
  const pod = name ? alive().find((p) => p.name === name) : ready()[0];
  if (!pod) return print(name ? `pod "${name}" not found` : "No pod is ready yet");
  stopPod(pod);
  print(`pod "${pod.name}" deleted. Kubernetes starts a replacement.`);
  showStats();
}

function scale(text, print) {
  const number = Math.min(Math.max(Number(text), 1), MAX);
  want.replicas = number;
  print(`Scaled to ${number} pods${number === Number(text) ? "" : ` (this small cluster runs 1 to ${MAX})`}`);
  showStats();
}

function runCluster(command, print) {
  const remove = command.match(/^kubectl delete pods?(?:\s+(\S+))?$/);
  const size = command.match(/^kubectl scale\b.*?--replicas[= ](\d+)/);
  if (command === "deploy") deploy(print);
  else if (/^kubectl get (pods?|po)$/.test(command)) {
    for (const p of alive()) print(`${p.name}  ${p.phase === "ready" ? "Running" : "ContainerCreating"}`);
  } else if (remove) deletePod(remove[1], print);
  else if (size) scale(size[1], print);
  else if (command === "help") {
    print("deploy, kubectl get pods, kubectl delete pod <name>, kubectl scale --replicas=8, clear");
  } else return false;
}

const { print, execute } = terminal("", runCluster, [
  ["Deploy new version", "deploy"],
  ["Delete a pod", "kubectl delete pod"],
  ["Scale up", () => `kubectl scale --replicas=${Math.min(want.replicas + 2, MAX)}`],
  ["Scale down", () => `kubectl scale --replicas=${Math.max(want.replicas - 2, 1)}`],
  ["List pods", "kubectl get pods"],
]);

/* personal terminal */
function runShell(command, say) {
  if (command === "help") say("whoami, projects, skills, learning, experience, contact, snake, clear");
  else if (command === "snake") {
    say("Starting Pipeline snake", "good");
    document.dispatchEvent(new Event("play-snake"));
  } else return false;
}
terminal("me-", runShell, ["whoami", "projects", "skills", "learning", "experience", "contact", "snake", "help"].map((name) => [name, name]));

for (let i = 0; i < want.replicas; i += 1) startPod(true);
showStats();
setInterval(reconcile, 300);
