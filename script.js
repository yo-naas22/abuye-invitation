/* ==========================================================================
   abuye-invitation — Pure vanilla JavaScript (no frameworks, no backend)
   Includes:
     1. Smooth 3-page invitation flow
     2. Viewport-safe dodging "NO" button (desktop + mobile touch)
     3. Subtle canvas celebration on Page 2
     4. Self-contained vector PDF 1.4 generator for Page 3 download
   ========================================================================== */

(() => {
  'use strict';

  // DOM references
  const pages = {
    1: document.getElementById('page-1'),
    2: document.getElementById('page-2'),
    3: document.getElementById('page-3'),
  };
  const stepDots = Array.from(document.querySelectorAll('[data-step-dot]'));
  const yesBtn = document.getElementById('yes-btn');
  const noBtn = document.getElementById('no-btn');
  const noPlaceholder = document.getElementById('no-btn-placeholder');
  const page1Actions = document.getElementById('page-1-actions');
  const continueBtn = document.getElementById('continue-btn');
  const downloadBtn = document.getElementById('download-pdf-btn');
  const downloadBtnText = document.getElementById('download-btn-text');
  const downloadStatus = document.getElementById('download-status');
  const restartBtn = document.getElementById('restart-btn');
  const confettiCanvas = document.getElementById('confetti-canvas');

  let currentPage = 1;
  let isTransitioning = false;

  // State for the moving NO button
  let isNoRoaming = false;
  let noTargetX = null;
  let noTargetY = null;
  let lastMoveTime = 0;
  let dodgeCount = 0;
  const MOVE_COOLDOWN_MS = 140;

  // Animation frame handle for confetti
  let confettiRaf = null;
  let downloadFeedbackTimer = null;

  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------------
   * Navigation between the 3 pages
   * ------------------------------------------------------------------------ */

  function updateStepDots(activeNum) {
    stepDots.forEach((dot) => {
      const n = Number(dot.dataset.stepDot);
      dot.classList.toggle('is-active', n === activeNum);
      dot.classList.toggle('is-done', n < activeNum);
    });
  }

  function showPage(targetNum) {
    if (isTransitioning || targetNum === currentPage) return;
    const fromEl = pages[currentPage];
    const toEl = pages[targetNum];
    if (!fromEl || !toEl) return;

    isTransitioning = true;

    // Hide the roaming NO button whenever leaving Page 1
    if (currentPage === 1 && targetNum !== 1) {
      hideNoButton();
    }

    fromEl.classList.remove('is-active');
    fromEl.classList.add('is-leaving');

    const exitDelay = prefersReducedMotion() ? 20 : 280;

    window.setTimeout(() => {
      fromEl.hidden = true;
      fromEl.classList.remove('is-leaving');

      // Reset NO button back home when returning to Page 1
      if (targetNum === 1) {
        resetNoButton();
      }

      toEl.hidden = false;
      // Force layout so entry transition plays cleanly
      void toEl.offsetWidth;
      toEl.classList.add('is-active');

      currentPage = targetNum;
      updateStepDots(targetNum);
      window.scrollTo({ top: 0, behavior: 'auto' });

      // Move keyboard focus smoothly to the new page heading
      const heading = toEl.querySelector('h1');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }

      if (targetNum === 2) {
        launchCelebration();
      } else {
        stopCelebration();
      }

      if (targetNum !== 3) {
        resetDownloadFeedback();
      }

      isTransitioning = false;
    }, exitDelay);
  }

  /* ------------------------------------------------------------------------
   * Moving "NO" button (desktop hover/click + mobile touch)
   * ------------------------------------------------------------------------ */

  function getViewportBox() {
    const vv = window.visualViewport;
    if (vv) {
      return {
        offsetLeft: vv.offsetLeft,
        offsetTop: vv.offsetTop,
        width: vv.width,
        height: vv.height,
      };
    }
    return {
      offsetLeft: 0,
      offsetTop: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };
  }

  function rectsOverlap(a, b, pad = 16) {
    return !(
      a.right + pad < b.left ||
      a.left - pad > b.right ||
      a.bottom + pad < b.top ||
      a.top - pad > b.bottom
    );
  }

  function promoteNoButtonToFixed() {
    if (isNoRoaming) return;

    const rect = noBtn.getBoundingClientRect();

    // Start placeholder at NO's exact width, then smoothly collapse it
    // so YES! glides gracefully to the center without a jarring snap.
    noPlaceholder.style.width = `${rect.width}px`;
    noPlaceholder.style.height = `${rect.height}px`;
    noPlaceholder.classList.remove('is-collapsing');
    noPlaceholder.classList.add('is-active');
    void noPlaceholder.offsetWidth;
    noPlaceholder.classList.add('is-collapsing');

    // Pin exact current coordinates with transition temporarily disabled
    // BEFORE moving to document.body, so the button never enters normal flow
    // at the bottom of <body> or triggers a stray scrollbar/resize event.
    noBtn.style.transition = 'none';
    noBtn.style.width = `${rect.width}px`;
    noBtn.style.height = `${rect.height}px`;
    noBtn.style.left = `${rect.left}px`;
    noBtn.style.top = `${rect.top}px`;
    noTargetX = rect.left;
    noTargetY = rect.top;

    // Moving to document.body guarantees position: fixed is viewport-relative
    // even if a parent card has transform/filter styles.
    noBtn.classList.add('is-roaming');
    document.body.appendChild(noBtn);

    // Commit starting coordinates before re-enabling the smooth transition
    void noBtn.offsetWidth;
    noBtn.style.transition = '';
    isNoRoaming = true;
  }

  function pickSafeRandomPosition(pointerX, pointerY) {
    const vp = getViewportBox();
    const btnRect = noBtn.getBoundingClientRect();
    const bw = parseFloat(noBtn.style.width) || btnRect.width || 116;
    const bh = parseFloat(noBtn.style.height) || btnRect.height || 48;
    const currentLeft = typeof noTargetX === 'number' ? noTargetX : btnRect.left;
    const currentTop = typeof noTargetY === 'number' ? noTargetY : btnRect.top;

    const margin = 16;
    const minX = margin;
    const minY = margin;
    const maxX = Math.max(minX, vp.width - bw - margin);
    const maxY = Math.max(minY, vp.height - bh - margin);

    const yesRect = yesBtn.getBoundingClientRect();
    const minJumpDist = Math.min(150, Math.max(80, Math.hypot(vp.width, vp.height) * 0.18));

    let bestPos = null;
    let bestScore = -Infinity;

    for (let i = 0; i < 45; i += 1) {
      const x = minX + Math.random() * (maxX - minX);
      const y = minY + Math.random() * (maxY - minY);
      const candidate = { left: x, top: y, right: x + bw, bottom: y + bh };

      const centerX = x + bw / 2;
      const centerY = y + bh / 2;
      const oldCenterX = currentLeft + bw / 2;
      const oldCenterY = currentTop + bh / 2;

      const jumpDist = Math.hypot(centerX - oldCenterX, centerY - oldCenterY);
      const pointerDist =
        typeof pointerX === 'number' && typeof pointerY === 'number'
          ? Math.hypot(centerX - pointerX, centerY - pointerY)
          : 999;

      const hitsYes = rectsOverlap(candidate, yesRect, 24);

      if (!hitsYes && jumpDist >= minJumpDist && pointerDist >= 85) {
        return { x, y };
      }

      // Score fallback candidate so we still land cleanly away from YES & pointer
      const score = (hitsYes ? -1000 : 0) + jumpDist * 0.65 + Math.min(pointerDist, 220) * 0.5;
      if (score > bestScore) {
        bestScore = score;
        bestPos = { x, y };
      }
    }

    return bestPos || { x: minX, y: minY };
  }

  function moveNoButton(pointerX, pointerY, force = false) {
    if (currentPage !== 1) return;

    const now = Date.now();
    if (!force && now - lastMoveTime < MOVE_COOLDOWN_MS) return;
    lastMoveTime = now;

    promoteNoButtonToFixed();

    const { x, y } = pickSafeRandomPosition(pointerX, pointerY);
    const targetX = Math.round(x);
    const targetY = Math.round(y);
    noTargetX = targetX;
    noTargetY = targetY;
    dodgeCount += 1;

    // Slight playful tilt that alternates gently
    const tilt = prefersReducedMotion() ? 0 : (dodgeCount % 2 === 0 ? 1 : -1) * (3 + Math.random() * 4);

    noBtn.style.left = `${targetX}px`;
    noBtn.style.top = `${targetY}px`;
    noBtn.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
  }

  function clampNoButtonToViewport() {
    if (!isNoRoaming || currentPage !== 1) return;

    const vp = getViewportBox();
    const bw = parseFloat(noBtn.style.width) || noBtn.getBoundingClientRect().width || 116;
    const bh = parseFloat(noBtn.style.height) || noBtn.getBoundingClientRect().height || 48;
    const margin = 16;

    const minX = margin;
    const minY = margin;
    const maxX = Math.max(minX, vp.width - bw - margin);
    const maxY = Math.max(minY, vp.height - bh - margin);

    const baseX = typeof noTargetX === 'number' ? noTargetX : minX;
    const baseY = typeof noTargetY === 'number' ? noTargetY : minY;

    const clampedX = Math.round(Math.min(Math.max(baseX, minX), maxX));
    const clampedY = Math.round(Math.min(Math.max(baseY, minY), maxY));

    if (clampedX !== baseX || clampedY !== baseY) {
      noTargetX = clampedX;
      noTargetY = clampedY;
      noBtn.style.left = `${clampedX}px`;
      noBtn.style.top = `${clampedY}px`;
    }
  }

  function hideNoButton() {
    noBtn.classList.add('is-hidden');
    noBtn.setAttribute('aria-hidden', 'true');
    noBtn.tabIndex = -1;
  }

  function resetNoButton() {
    isNoRoaming = false;
    noTargetX = null;
    noTargetY = null;
    dodgeCount = 0;
    lastMoveTime = 0;

    noBtn.classList.remove('is-roaming', 'is-hidden');
    noBtn.removeAttribute('aria-hidden');
    noBtn.tabIndex = 0;
    noBtn.style.transition = '';
    noBtn.style.left = '';
    noBtn.style.top = '';
    noBtn.style.width = '';
    noBtn.style.height = '';
    noBtn.style.transform = '';

    noPlaceholder.classList.remove('is-active', 'is-collapsing');
    noPlaceholder.style.width = '';
    noPlaceholder.style.height = '';

    if (noBtn.parentElement !== page1Actions) {
      page1Actions.appendChild(noBtn);
    }
  }

  // Desktop: move smoothly as soon as the mouse approaches
  noBtn.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      moveNoButton(e.clientX, e.clientY);
    }
  });

  // Mobile touch: prevent synthetic click/zoom and dodge immediately
  noBtn.addEventListener(
    'touchstart',
    (e) => {
      e.preventDefault();
      const touch = e.touches && e.touches[0];
      moveNoButton(touch ? touch.clientX : undefined, touch ? touch.clientY : undefined);
    },
    { passive: false }
  );

  // Fallback for pointer devices without hover or fast clicks
  noBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    moveNoButton(e.clientX, e.clientY);
  });

  // Keyboard or synthetic click safety net
  noBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    moveNoButton(e.clientX, e.clientY);
  });

  window.addEventListener('resize', clampNoButtonToViewport);
  window.addEventListener('orientationchange', () => {
    window.setTimeout(clampNoButtonToViewport, 120);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', clampNoButtonToViewport);
  }

  /* ------------------------------------------------------------------------
   * Subtle celebratory particles on Page 2 (soft pink, beige, cream & gold)
   * ------------------------------------------------------------------------ */

  function stopCelebration() {
    if (confettiRaf !== null) {
      window.cancelAnimationFrame(confettiRaf);
      confettiRaf = null;
    }
    const ctx = confettiCanvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    }
  }

  function launchCelebration() {
    stopCelebration();
    if (prefersReducedMotion()) return;

    const ctx = confettiCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    confettiCanvas.width = Math.floor(width * dpr);
    confettiCanvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = ['#e4b6b8', '#d99fa1', '#ebd6c3', '#d7be9e', '#f4dadc', '#c89b8d'];
    const count = width < 600 ? 34 : 52;

    const particles = Array.from({ length: count }, () => {
      const fromLeft = Math.random() < 0.5;
      return {
        x: fromLeft ? width * (0.2 + Math.random() * 0.25) : width * (0.55 + Math.random() * 0.25),
        y: height * (0.2 + Math.random() * 0.16),
        vx: (Math.random() - 0.5) * 4.4,
        vy: -3.2 - Math.random() * 3.6,
        gravity: 0.08 + Math.random() * 0.04,
        size: 4 + Math.random() * 5,
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.12,
        color: palette[Math.floor(Math.random() * palette.length)],
        shape: Math.random() < 0.35 ? 'circle' : 'rect',
        alpha: 0.85,
      };
    });

    const startTime = performance.now();
    const duration = 3100;

    function tick(now) {
      const elapsed = now - startTime;
      const fade = elapsed > duration - 900 ? Math.max(0, (duration - elapsed) / 900) : 1;

      ctx.clearRect(0, 0, width, height);

      let alive = 0;
      for (const p of particles) {
        p.vy += p.gravity;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.992;
        p.rotation += p.rotSpeed;

        if (p.y < height + 24 && fade > 0) {
          alive += 1;
          ctx.save();
          ctx.globalAlpha = p.alpha * fade;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;

          if (p.shape === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillRect(-p.size / 2, -p.size * 0.28, p.size, p.size * 0.56);
          }

          ctx.restore();
        }
      }

      if (alive > 0 && elapsed < duration) {
        confettiRaf = window.requestAnimationFrame(tick);
      } else {
        stopCelebration();
      }
    }

    confettiRaf = window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------------------
   * Self-contained pure vanilla JS PDF 1.4 generator
   * Works 100% offline, zero external libraries, compatible with GitHub Pages
   * ------------------------------------------------------------------------ */

  // Compact approximate AFM glyph width ratios (in em units) for accurate centering
  const HELVETICA_WIDTHS = {
    ' ': 0.278, '.': 0.278, ',': 0.278, ':': 0.278, ';': 0.278, '!': 0.278,
    '-': 0.333, "'": 0.191, '"': 0.355, '\xb7': 0.278, '|': 0.26,
    I: 0.278, J: 0.5, L: 0.556, F: 0.611, E: 0.667, P: 0.667, S: 0.667,
    T: 0.611, Z: 0.611, A: 0.667, B: 0.667, C: 0.722, D: 0.722, G: 0.778,
    H: 0.722, K: 0.667, M: 0.833, N: 0.722, O: 0.778, Q: 0.778, R: 0.722,
    U: 0.722, V: 0.667, W: 0.944, X: 0.667, Y: 0.667,
    a: 0.556, b: 0.556, c: 0.5, d: 0.556, e: 0.556, f: 0.278, g: 0.556,
    h: 0.556, i: 0.222, j: 0.222, k: 0.5, l: 0.222, m: 0.833, n: 0.556,
    o: 0.556, p: 0.556, q: 0.556, r: 0.333, s: 0.5, t: 0.278, u: 0.556,
    v: 0.5, w: 0.722, x: 0.5, y: 0.5, z: 0.5,
  };

  const TIMES_WIDTHS = {
    ' ': 0.25, '.': 0.25, ',': 0.25, ':': 0.278, ';': 0.278, '!': 0.333,
    '-': 0.333, "'": 0.18, '"': 0.408, '\xb7': 0.25,
    I: 0.333, J: 0.389, L: 0.611, F: 0.556, E: 0.611, P: 0.556, S: 0.556,
    T: 0.611, Z: 0.611, A: 0.722, B: 0.667, C: 0.667, D: 0.722, G: 0.722,
    H: 0.722, K: 0.722, M: 0.889, N: 0.722, O: 0.722, Q: 0.722, R: 0.667,
    U: 0.722, V: 0.722, W: 0.944, X: 0.722, Y: 0.722,
    a: 0.444, b: 0.5, c: 0.444, d: 0.5, e: 0.444, f: 0.333, g: 0.5,
    h: 0.5, i: 0.278, j: 0.278, k: 0.5, l: 0.278, m: 0.778, n: 0.5,
    o: 0.5, p: 0.5, q: 0.5, r: 0.333, s: 0.389, t: 0.278, u: 0.5,
    v: 0.5, w: 0.722, x: 0.5, y: 0.5, z: 0.444,
  };

  function measurePdfText(text, fontSize, isSerif, charSpace = 0) {
    const table = isSerif ? TIMES_WIDTHS : HELVETICA_WIDTHS;
    const fallback = isSerif ? 0.5 : 0.556;
    let total = 0;
    for (let i = 0; i < text.length; i += 1) {
      total += (table[text[i]] ?? fallback) * fontSize;
      if (i < text.length - 1) total += charSpace;
    }
    return total;
  }

  function escapePdfString(str) {
    return str
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function stringToWinAnsiBytes(str) {
    const bytes = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i += 1) {
      bytes[i] = str.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  function formatNum(n) {
    return Number(n).toFixed(2).replace(/\.00$/, '');
  }

  function buildAcceptancePdfBytes() {
    // A4 portrait dimensions in PDF points (1 pt = 1/72 in)
    const pageW = 595.28;
    const pageH = 841.89;
    const cx = pageW / 2;

    const ops = [];

    // Full-page soft cream background (#FAF5EE)
    ops.push('0.980 0.961 0.933 rg');
    ops.push(`0 0 ${formatNum(pageW)} ${formatNum(pageH)} re f`);

    // Subtle soft blush corner accent strip along top of page
    ops.push('0.961 0.894 0.894 rg');
    ops.push(`0 ${formatNum(pageH - 12)} ${formatNum(pageW)} 12 re f`);

    // Card soft beige shadow (#ECE1D5)
    ops.push('0.925 0.882 0.835 rg');
    ops.push('69 127 467.28 584 re f');

    // Card ivory paper (#FFFDF9) + subtle beige outer border (#D4C1B0)
    ops.push('1.000 0.992 0.976 rg');
    ops.push('0.831 0.757 0.690 RG');
    ops.push('0.9 w');
    ops.push('64 132 467.28 584 re B');

    // Inner delicate soft-pink stationery border (#E6C4C6)
    ops.push('0.902 0.769 0.776 RG');
    ops.push('0.8 w');
    ops.push('80 148 435.28 548 re S');

    // Subtle innermost hairline beige frame (#EAE0D5)
    ops.push('0.918 0.878 0.835 RG');
    ops.push('0.45 w');
    ops.push('87 155 421.28 532 re S');

    // Top small blush accent bar
    ops.push('0.851 0.624 0.631 RG');
    ops.push('1.8 w');
    ops.push(`${formatNum(cx - 26)} 632 m ${formatNum(cx + 26)} 632 l S`);

    // Helper for centered text drawing
    function drawCentered(text, y, fontKey, fontSize, rgb, isSerif, charSpace = 0) {
      const w = measurePdfText(text, fontSize, isSerif, charSpace);
      const x = cx - w / 2;
      ops.push('BT');
      ops.push(`/${fontKey} ${formatNum(fontSize)} Tf`);
      if (charSpace !== 0) {
        ops.push(`${formatNum(charSpace)} Tc`);
      } else {
        ops.push('0 Tc');
      }
      ops.push(`${rgb} rg`);
      ops.push(`1 0 0 1 ${formatNum(x)} ${formatNum(y)} Tm`);
      ops.push(`(${escapePdfString(text)}) Tj`);
      ops.push('ET');
    }

    // Eyebrow label
    drawCentered(
      'MONDAY MORNING  \xb7  ABUYE',
      598,
      'F1',
      9.2,
      '0.576 0.502 0.478',
      false,
      2.2
    );

    // Main heading
    drawCentered(
      'YOUR OFFICIAL YES!',
      542,
      'F2',
      20.5,
      '0.545 0.310 0.333',
      false,
      2.4
    );

    // Delicate divider line with tiny rotated blush diamond in the center
    ops.push('0.831 0.757 0.690 RG');
    ops.push('0.75 w');
    ops.push(`${formatNum(cx - 72)} 510 m ${formatNum(cx - 10)} 510 l S`);
    ops.push(`${formatNum(cx + 10)} 510 m ${formatNum(cx + 72)} 510 l S`);

    ops.push('0.851 0.624 0.631 rg');
    ops.push(`${formatNum(cx)} 513.5 m ${formatNum(cx + 3.5)} 510 l ${formatNum(cx)} 506.5 l ${formatNum(cx - 3.5)} 510 l h f`);

    // Exact acceptance letter copy (clean Times-Roman serif)
    drawCentered(
      '"Okay boy, I\'d love to go with you',
      452,
      'F3',
      17.5,
      '0.235 0.184 0.173',
      true,
      0
    );
    drawCentered(
      'to Abuye on Monday morning.',
      422,
      'F3',
      17.5,
      '0.235 0.184 0.173',
      true,
      0
    );
    drawCentered(
      'It\'s a date! Looking forward to it."',
      380,
      'F3',
      17.5,
      '0.235 0.184 0.173',
      true,
      0
    );

    // Delicate sign-off divider
    ops.push('0.855 0.796 0.745 RG');
    ops.push('0.65 w');
    ops.push(`${formatNum(cx - 82)} 318 m ${formatNum(cx + 82)} 318 l S`);

    // Sign-off label and name
    drawCentered(
      'ACCEPTED BY',
      288,
      'F1',
      8.5,
      '0.576 0.502 0.478',
      false,
      2.0
    );
    drawCentered(
      'Mahii',
      252,
      'F4',
      26,
      '0.545 0.310 0.333',
      true,
      0.4
    );

    // Gentle bottom note inside the card
    drawCentered(
      'Abuye Invitation  \xb7  Saved as a little memory',
      188,
      'F1',
      8.2,
      '0.620 0.545 0.522',
      false,
      0.8
    );

    const streamStr = ops.join('\n') + '\n';
    const streamBytes = stringToWinAnsiBytes(streamStr);

    const objects = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${formatNum(pageW)} ${formatNum(pageH)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R /F4 7 0 R >> >> /Contents 8 0 R >>\nendobj\n`,
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
      '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>\nendobj\n',
      '7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic /Encoding /WinAnsiEncoding >>\nendobj\n',
      `8 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamStr}endstream\nendobj\n`,
    ];

    // Assemble PDF with exact byte offsets for the xref table
    const chunks = [];
    let byteOffset = 0;

    // PDF 1.4 binary-comment header (exact raw bytes)
    const headerBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a,                   // %<binary marker>\n
    ]);
    chunks.push(headerBytes);
    byteOffset += headerBytes.length;

    const offsets = [0]; // object 0 is always free
    for (const objStr of objects) {
      offsets.push(byteOffset);
      const objBytes = stringToWinAnsiBytes(objStr);
      chunks.push(objBytes);
      byteOffset += objBytes.length;
    }

    const xrefStart = byteOffset;
    let xref = `xref\n0 ${objects.length + 1}\n`;
    xref += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i += 1) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }

    const trailer =
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
      `startxref\n${xrefStart}\n%%EOF\n`;

    chunks.push(stringToWinAnsiBytes(xref + trailer));

    // Merge all byte chunks into a single Uint8Array
    const totalLength = chunks.reduce((sum, arr) => sum + arr.length, 0);
    const pdfBytes = new Uint8Array(totalLength);
    let writePos = 0;
    for (const arr of chunks) {
      pdfBytes.set(arr, writePos);
      writePos += arr.length;
    }

    return pdfBytes;
  }

  function resetDownloadFeedback() {
    if (downloadFeedbackTimer) {
      window.clearTimeout(downloadFeedbackTimer);
      downloadFeedbackTimer = null;
    }
    downloadBtn.classList.remove('is-downloaded');
    downloadBtnText.textContent = 'Download PDF';
    downloadStatus.textContent = '';
  }

  function triggerPdfDownload() {
    try {
      const pdfBytes = buildAcceptancePdfBytes();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = 'Mahii-Official-Yes.pdf';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Delay revocation so mobile browsers have time to finish saving
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);

      downloadBtn.classList.add('is-downloaded');
      downloadBtnText.textContent = 'PDF Downloaded';
      downloadStatus.textContent = 'Saved as Mahii-Official-Yes.pdf';

      if (downloadFeedbackTimer) {
        window.clearTimeout(downloadFeedbackTimer);
      }
      downloadFeedbackTimer = window.setTimeout(resetDownloadFeedback, 4500);
    } catch (err) {
      downloadStatus.textContent = 'Could not generate the PDF. Please try again.';
    }
  }

  /* ------------------------------------------------------------------------
   * Event wiring
   * ------------------------------------------------------------------------ */

  yesBtn.addEventListener('click', () => showPage(2));
  continueBtn.addEventListener('click', () => showPage(3));
  downloadBtn.addEventListener('click', triggerPdfDownload);
  restartBtn.addEventListener('click', () => showPage(1));
})();
