// Crab Lab · "Crack it like a pro" demo + the hero crab that cracks the headline.

(() => {
  /* ---------- Crack it like a pro ---------- */
  const slider = document.getElementById("crack-slider");
  if (slider) {
    const svg = slider.closest("section").querySelector(".crack-svg");
    const L = document.getElementById("leg-l");
    const R = document.getElementById("leg-r");
    const joint = document.getElementById("joint");
    const meat = document.getElementById("meat");
    const crack = document.getElementById("crack-lines");
    const drip = document.getElementById("drip");
    const hints = { down: "hint-down", up: "hint-up", pull: "hint-pull" };
    const steps = document.querySelectorAll("#crack-steps li");
    const playBtn = document.getElementById("crack-play");
    let cracked = false;

    const ease = (t) => 1 - Math.pow(1 - t, 3);

    function draw(v) {
      let angle = 0;
      let gap = 0;
      if (v >= 25 && v < 50) angle = ease((v - 25) / 25) * 13;                 // bend down
      else if (v >= 50 && v < 75) angle = 13 - ease((v - 50) / 25) * 24;        // bend back up
      else if (v >= 75) {
        angle = -11 + Math.min(1, (v - 75) / 7) * 11;                           // straighten
        gap = ease((v - 75) / 25) * 120;                                        // pull apart
      }
      const lift = Math.abs(angle) * 0.9;
      L.setAttribute("transform", `translate(${-gap / 2} ${angle > 0 ? lift : -lift}) rotate(${angle} 400 160)`);
      R.setAttribute("transform", `translate(${gap / 2} ${angle > 0 ? lift : -lift}) rotate(${-angle} 400 160)`);

      // The joint snaps once you bend past halfway into "crack down".
      const nowCracked = v >= 34;
      if (nowCracked && !cracked) svg.classList.remove("burst"), void svg.getBBox(), svg.classList.add("burst");
      if (!nowCracked) svg.classList.remove("burst");
      cracked = nowCracked;
      joint.style.opacity = nowCracked ? 0 : 1;
      crack.style.opacity = nowCracked && v < 78 ? 1 : 0;
      crack.setAttribute("transform", `translate(0 ${angle > 0 ? lift : -lift})`);

      const stretch = v < 76 ? 0 : (gap + 60) / 124;
      meat.style.opacity = stretch ? 1 : 0;
      meat.setAttribute("transform", `translate(400 160) scale(${Math.max(stretch, 0.4)} 1)`);
      drip.style.opacity = v > 94 ? 1 : 0;

      const stage = v < 25 ? 0 : v < 50 ? 1 : v < 75 ? 2 : 3;
      document.getElementById(hints.down).classList.toggle("show", stage === 0 || stage === 1);
      document.getElementById(hints.up).classList.toggle("show", stage === 2);
      document.getElementById(hints.pull).classList.toggle("show", stage === 3 && v < 96);
      steps.forEach((li, i) => li.classList.toggle("active", i === stage));
      slider.setAttribute("aria-valuetext", steps[stage]?.querySelector("b")?.textContent || "");
      slider.style.setProperty("--fill", `${v}%`);
    }

    slider.addEventListener("input", () => draw(Number(slider.value)));
    draw(0);

    let playing = null;
    playBtn?.addEventListener("click", () => {
      cancelAnimationFrame(playing);
      const start = performance.now();
      const dur = 5200;
      const tick = (t) => {
        const p = Math.min(1, (t - start) / dur);
        slider.value = Math.round(p * 100);
        draw(Number(slider.value));
        if (p < 1) playing = requestAnimationFrame(tick);
      };
      playing = requestAnimationFrame(tick);
    });

    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(() => playBtn?.click(), 400);
      }
    }, { threshold: 0.6 });
    io.observe(slider.closest("section"));
  }

  /* ---------- Hero: the crab jumps on the headline and cracks it ---------- */
  const crabBtn = document.getElementById("hero-crab");
  const word = document.getElementById("crack-word");
  if (crabBtn && word) {
    const crab = crabBtn.querySelector("img");
    const debris = word.querySelector(".debris");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let busy = false;

    function burst() {
      debris.innerHTML = Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2 + Math.random() * 0.4;
        const d = 0.6 + Math.random() * 0.9;
        return `<i style="--x:${(Math.cos(a) * d).toFixed(2)}em;--y:${(Math.sin(a) * d - 0.3).toFixed(2)}em;--r:${Math.round(Math.random() * 540 - 270)}deg;--s:${(0.6 + Math.random() * 0.8).toFixed(2)}"></i>`;
      }).join("");
    }

    async function attack() {
      if (busy) return;
      if (reduce) {
        word.classList.toggle("cracked");
        return;
      }
      busy = true;
      word.classList.remove("cracked", "shake");
      crabBtn.classList.add("attacking");
      const c = crab.getBoundingClientRect();
      const w = word.getBoundingClientRect();
      const scale = Math.min(0.75, (w.height * 0.95) / c.height);
      const tx = w.left + w.width * 0.5 - (c.left + c.width / 2);
      const ty = w.top - c.height * scale * 0.25 - (c.top + c.height / 2);
      const at = (dx = 0, dy = 0, sx = scale, sy = scale, r = 0) => `translate(${tx + dx}px, ${ty + dy}px) scale(${sx}, ${sy}) rotate(${r}deg)`;

      // Jump across in an arc and land on the word
      await crab.animate(
        [
          { transform: "translate(0,0) scale(1) rotate(0deg)" },
          { transform: `translate(${tx * 0.5}px, ${ty * 0.5 - 140}px) scale(${(1 + scale) / 2}) rotate(-20deg)`, offset: 0.55 },
          { transform: at(0, 0, scale * 1.12, scale * 0.85) , offset: 0.9 },
          { transform: at() },
        ],
        { duration: 700, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" }
      ).finished;

      // Pinch, pinch...
      for (const r of [-10, 10]) {
        await crab.animate(
          [{ transform: at() }, { transform: at(0, 16, scale * 1.1, scale * 0.86, r) }, { transform: at() }],
          { duration: 230, easing: "ease-in-out", fill: "forwards" }
        ).finished;
      }
      // ...CRACK
      burst();
      word.classList.add("cracked", "shake");
      await crab.animate(
        [{ transform: at() }, { transform: at(0, -30, scale * 1.05, scale * 1.05, -6) }, { transform: at() }],
        { duration: 380, easing: "ease-out", fill: "forwards" }
      ).finished;
      await wait(500);

      // Hop back home
      await crab.animate(
        [
          { transform: at() },
          { transform: `translate(${tx * 0.5}px, ${ty * 0.5 - 110}px) scale(${(1 + scale) / 2}) rotate(16deg)`, offset: 0.5 },
          { transform: "translate(0,0) scale(1) rotate(0deg)" },
        ],
        { duration: 650, easing: "cubic-bezier(.3,.7,.4,1)", fill: "forwards" }
      ).finished;
      crabBtn.classList.remove("attacking");
      word.classList.remove("shake");
      busy = false;
    }

    crabBtn.addEventListener("click", attack);
    word.addEventListener("click", attack);
    if (!reduce) setTimeout(attack, 1200);
  }
})();
