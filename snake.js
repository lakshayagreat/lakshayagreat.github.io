// Pipeline snake: collect every tool, avoid the bugs.
{
  const $ = (id) => document.getElementById(id);
  const canvas = $("g-canvas");
  const ctx = canvas.getContext("2d");
  const field = canvas.parentElement;
  const CELLS = 16;
  const CELL = canvas.width / CELLS;
  const TOOLS = [
    ["git.svg", "Git"], ["linux.webp", "Linux"], ["python.svg", "Python"], ["docker.svg", "Docker"],
    ["jenkins.svg", "Jenkins"], ["githubactions.svg", "GitHub Actions"], ["terraform.svg", "Terraform"],
    ["aws.svg", "AWS"], ["kubernetes.svg", "Kubernetes"], ["helm.svg", "Helm"], ["ansible.svg", "Ansible"],
    ["argocd.svg", "Argo CD"], ["prometheus.svg", "Prometheus"], ["grafana.svg", "Grafana"],
  ].map(([file, name]) => {
    const image = new Image();
    image.addEventListener("load", () => draw());
    image.src = `images/tools/${file}`;
    return { image, name };
  });
  const DIRS = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
  const KEYS = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down" };

  let snake, dir, turns, food, bugs, score, playing = false, timer = 0;
  let best = 0;
  try { best = Number(localStorage.getItem("snake-best")) || 0; } catch { /* storage can be off */ }
  $("g-best").textContent = best;

  const same = (a, b) => a[0] === b[0] && a[1] === b[1];

  function freeCell() {
    const head = snake[0];
    for (;;) {
      const cell = [Math.floor(Math.random() * CELLS), Math.floor(Math.random() * CELLS)];
      const taken = [...snake, ...bugs, ...(food ? [food] : [])].some((c) => same(c, cell));
      const near = Math.abs(cell[0] - head[0]) + Math.abs(cell[1] - head[1]) < 4;
      if (!taken && !near) return cell;
    }
  }

  function reset() {
    snake = [[6, 8], [5, 8], [4, 8]];
    dir = "right";
    turns = [];
    bugs = [];
    score = 0;
    food = null;
    food = freeCell();
    $("g-score").textContent = 0;
  }

  function start() {
    reset();
    playing = true;
    $("g-over").hidden = true;
    field.classList.add("on");
    $("g-log").textContent = `Next up: ${TOOLS[0].name}`;
    draw();
    schedule();
  }

  function finish(won) {
    playing = false;
    clearTimeout(timer);
    field.classList.remove("on");
    if (score > best) {
      best = score;
      $("g-best").textContent = best;
      try { localStorage.setItem("snake-best", best); } catch { /* storage can be off */ }
    }
    $("g-title").textContent = won ? "Release shipped!" : "Build failed";
    $("g-text").textContent = won ? "You collected all 14 tools. That is a full DevOps stack." : `You collected ${score} of 14 tools. Fix the bug and run it again.`;
    $("g-play").textContent = "Play again";
    $("g-over").hidden = false;
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(step, 190 - score * 6);
  }

  function step() {
    if (!playing) return;
    if (document.hidden) return schedule(); // wait while the tab is in the background
    dir = turns.shift() || dir;
    const [dx, dy] = DIRS[dir];
    const head = [(snake[0][0] + dx + CELLS) % CELLS, (snake[0][1] + dy + CELLS) % CELLS];
    const eats = same(head, food);
    const body = eats ? snake : snake.slice(0, -1);
    if ([...body, ...bugs].some((c) => same(c, head))) return finish(false);
    snake = [head, ...body];
    if (eats) {
      score += 1;
      $("g-score").textContent = score;
      if (score === TOOLS.length) {
        food = null;
        draw();
        return finish(true);
      }
      food = freeCell();
      if (score % 2 === 0) bugs.push(freeCell());
      $("g-log").textContent = `${TOOLS[score - 1].name} installed. Next up: ${TOOLS[score].name}`;
    }
    draw();
    schedule();
  }

  function turn(next) {
    if (!playing || turns.length > 2) return;
    const last = turns.at(-1) || dir;
    const back = DIRS[last][0] + DIRS[next][0] === 0 && DIRS[last][1] + DIRS[next][1] === 0;
    if (next !== last && !back) turns.push(next);
  }

  function drawBug([x, y]) {
    const cx = (x + 0.5) * CELL, cy = (y + 0.5) * CELL;
    ctx.strokeStyle = "#ff6b5e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const dy of [-8, 0, 8]) {
      ctx.moveTo(cx - 16, cy + dy * 1.4);
      ctx.lineTo(cx + 16, cy + dy * 1.4);
    }
    ctx.stroke();
    ctx.fillStyle = "#ff6b5e";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1, 10, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0a1726";
    ctx.fillRect(cx - 1, cy - 6, 2, 20);
  }

  function draw() {
    if (!snake) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#17304b";
    for (let x = 0; x < CELLS; x += 1) for (let y = 0; y < CELLS; y += 1) ctx.fillRect((x + 0.5) * CELL - 1.5, (y + 0.5) * CELL - 1.5, 3, 3);
    bugs.forEach(drawBug);
    if (food) {
      const { image } = TOOLS[Math.min(score, TOOLS.length - 1)];
      ctx.fillStyle = "#24496e";
      ctx.beginPath();
      ctx.arc((food[0] + 0.5) * CELL, (food[1] + 0.5) * CELL, CELL * 0.72, 0, Math.PI * 2);
      ctx.fill();
      if (image.complete && image.naturalWidth) ctx.drawImage(image, food[0] * CELL + 2, food[1] * CELL + 2, CELL - 4, CELL - 4);
    }
    snake.forEach(([x, y], i) => {
      ctx.fillStyle = i === 0 ? "#ffd98c" : i % 2 ? "#e5b45a" : "#cf9c3f";
      ctx.beginPath();
      ctx.roundRect(x * CELL + 2, y * CELL + 2, CELL - 4, CELL - 4, i === 0 ? 13 : 8);
      ctx.fill();
    });
    const [dx, dy] = DIRS[dir];
    ctx.fillStyle = "#0a1726";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc((snake[0][0] + 0.5) * CELL + dx * 7 + dy * side * 8, (snake[0][1] + 0.5) * CELL + dy * 7 + dx * side * 8, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  $("g-play").addEventListener("click", start);
  document.addEventListener("play-snake", () => {
    document.activeElement?.blur();
    canvas.scrollIntoView({ block: "center" });
    start();
  });
  document.addEventListener("keydown", (event) => {
    const next = KEYS[event.key];
    if (!playing || !next || event.target.matches("input")) return;
    event.preventDefault();
    turn(next);
  });
  for (const button of document.querySelectorAll(".pad button")) {
    button.addEventListener("pointerdown", () => turn(button.dataset.dir));
    button.addEventListener("click", (event) => { if (event.detail === 0) turn(button.dataset.dir); }); // keyboard press
  }

  let from = null;
  canvas.addEventListener("pointerdown", (event) => { from = [event.clientX, event.clientY]; });
  canvas.addEventListener("pointermove", (event) => {
    if (!from) return;
    const dx = event.clientX - from[0], dy = event.clientY - from[1];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
    from = [event.clientX, event.clientY];
  });
  for (const name of ["pointerup", "pointercancel"]) window.addEventListener(name, () => { from = null; });

  reset();
  draw();
}
