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

  /* ---------- Hero: tap the crab to crack the headline ---------- */
  const crabBtn = document.getElementById("hero-crab");
  const word = document.getElementById("crack-word");
  if (crabBtn && word) {
    const crackIt = () => {
      word.classList.remove("cracked");
      crabBtn.classList.remove("pinch");
      void word.offsetWidth;
      crabBtn.classList.add("pinch");
      setTimeout(() => word.classList.add("cracked"), 260);
    };
    crabBtn.addEventListener("click", crackIt);
    word.addEventListener("click", crackIt);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(crackIt, 900);
  }
})();
