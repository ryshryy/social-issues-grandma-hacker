/**
 * ============================================================================
 * Meridian Trust Bank — Smartphone Prop Simulator
 * ============================================================================
 * Single configuration object below lets crew/editors adjust all scene delays,
 * countdown speeds, auto-fill strings, and notification copy in one place.
 */
const SIMULATOR_CONFIG = {
  // Status bar / lock clock display
  displayTime: "8:47",
  displayDate: "Monday, November 30",

  // Beat 1: Phishing SMS banner delay after entering Beat 1 (ms)
  beat1SmsDelayMs: 1000,
  beat1SmsSender: "BANK-SECURITY",
  beat1SmsPreview:
    "URGENT ADVISORY: Unusual login attempt detected. Your account will be...",
  beat1SmsBodyBeforeLink:
    "URGENT ADVISORY: Unusual login attempt detected. Your account will be permanently frozen in 30 minutes to prevent fraud. Verify your identity immediately to keep your funds active:",
  beat1SmsUrl: "http://secure-bank-verify-update.net",

  // Beat 2: Spoofed Login Page & Countdown
  beat2CountdownStartSeconds: 4 * 60 + 59, // 04:59
  countdownTickMs: 1000, // 1000ms = real-time seconds; lower to speed up for takes

  // "Grandma Typing" timing & scripted typos/backspaces
  typingTiming: {
    minCharMs: 220, // Slow human keystroke floor
    maxCharMs: 350, // Slow human keystroke ceiling
    backspaceMs: 210, // Backspace erasure cadence
  },
  typingScripts: {
    // Types "rachel.paoc" -> pauses -> backspaces twice -> types "cot" -> "rachel.pacot"
    username: [
      { type: "rachel.paoc" },
      { pause: 620 },
      { backspace: 2 },
      { pause: 320 },
      { type: "cot" },
    ],
    // Types 6 chars -> pauses -> 2 wrong dots -> pauses -> backspaces twice -> finishes 10 dots
    password: [
      { type: "meridi" },
      { pause: 460 },
      { type: "xz" },
      { pause: 580 },
      { backspace: 2 },
      { pause: 320 },
      { type: "an26" },
    ],
    // Types "849" -> pauses to double-check SMS -> types "3" -> pauses -> backspaces -> "201" -> "849201"
    otp: [
      { type: "849" },
      { pause: 950 },
      { type: "3" },
      { pause: 620 },
      { backspace: 1 },
      { pause: 340 },
      { type: "201" },
    ],
  },

  // Beat 3: OTP Interception & Real SMS Drop
  beat3CountdownJumpSeconds: 1 * 60 + 12, // 01:12
  beat3OtpSmsDelayMs: 1500,
  beat3SmsSender: "MeridianBank",
  beat3SmsPreview: "Your OTP is 849201. Do NOT share this code...",
  beat3OtpCode: "849201",
  beat3OtpAutoHideMs: null, // Pinned until dismissed with × or Beat 4 begins

  // Beat 4: Processing Overlay Duration before auto-redirect to Beat 5
  beat4ProcessingDurationMs: 2500,

  // Beat 5: Official App & Cascading Drain Alerts
  beat5FirstAlertDelayMs: 250,
  beat5CascadeIntervalMs: 600,
  beat5AlertsAutoHideMs: 7000, // Slides alerts away so actor can tap Refresh cleanly (set null to keep pinned)
  beat5Alerts: [
    {
      sender: "Meridian Trust Bank",
      badgeType: "bank",
      text: "InstaPay Transfer of ₱1,000.00 completed to External Account.",
    },
    {
      sender: "Meridian Trust Bank",
      badgeType: "bank",
      text: "InstaPay Transfer of ₱850.00 completed to External Account.",
    },
    {
      sender: "Meridian Trust Bank",
      badgeType: "alert",
      text: "Security Alert: Your available balance is now ₱0.00.",
    },
  ],

  // Beat 5: Refresh button animation duration (must match CSS spinOnce)
  refreshSpinDurationMs: 400,
};

/* ============================================================================
 * DOM References
 * ============================================================================ */
const els = {
  statusBar: document.getElementById("statusBar"),
  statusTime: document.getElementById("statusTime"),
  homeClock: document.getElementById("homeClock"),
  homeDate: document.getElementById("homeDate"),
  homeIndicator: document.querySelector(".home-indicator"),
  notificationStack: document.getElementById("notificationStack"),

  screenHome: document.getElementById("screenHome"),
  screenMessages: document.getElementById("screenMessages"),
  screenBrowser: document.getElementById("screenBrowser"),
  screenBankApp: document.getElementById("screenBankApp"),

  messagesBackBtn: document.getElementById("messagesBackBtn"),
  messagesSenderName: document.getElementById("messagesSenderName"),
  messagesFullText: document.getElementById("messagesFullText"),
  messagesLinkText: document.getElementById("messagesLinkText"),
  phishingThreadLink: document.getElementById("phishingThreadLink"),

  urgencyTimer: document.getElementById("urgencyTimer"),
  spoofLoginView: document.getElementById("spoofLoginView"),
  spoofOtpView: document.getElementById("spoofOtpView"),
  spoofLoginForm: document.getElementById("spoofLoginForm"),
  spoofOtpForm: document.getElementById("spoofOtpForm"),

  loginUsername: document.getElementById("loginUsername"),
  loginPassword: document.getElementById("loginPassword"),
  btnLoginNext: document.getElementById("btnLoginNext"),
  otpInput: document.getElementById("otpInput"),
  btnOtpSubmit: document.getElementById("btnOtpSubmit"),
  processingOverlay: document.getElementById("processingOverlay"),

  balanceAmount: document.getElementById("balanceAmount"),
  balanceUpdated: document.getElementById("balanceUpdated"),
  btnRefreshBalance: document.getElementById("btnRefreshBalance"),
  refreshIcon: document.getElementById("refreshIcon"),

  cuePrev: document.getElementById("cuePrev"),
  cueNext: document.getElementById("cueNext"),
  cueReset: document.getElementById("cueReset"),
  cueStatus: document.getElementById("cueStatus"),
};

/* ============================================================================
 * Simulator State & Timer Registry
 * ============================================================================ */
const state = {
  currentBeat: 1,
  countdownRemaining: SIMULATOR_CONFIG.beat2CountdownStartSeconds,
  countdownIntervalId: null,
  timeouts: new Set(),
  autoTypeTimeouts: new Map(), // inputEl -> timeoutId
  activeTypingInputs: new Set(),
  refreshCount: 0,
  refreshTimeoutId: null,
};

function scheduleTimeout(fn, delayMs) {
  const id = window.setTimeout(() => {
    state.timeouts.delete(id);
    fn();
  }, delayMs);
  state.timeouts.add(id);
  return id;
}

function clearAllScheduledWork() {
  state.timeouts.forEach((id) => window.clearTimeout(id));
  state.timeouts.clear();
  state.refreshTimeoutId = null;

  if (state.countdownIntervalId !== null) {
    window.clearInterval(state.countdownIntervalId);
    state.countdownIntervalId = null;
  }

  stopAutoType(els.loginUsername);
  stopAutoType(els.loginPassword);
  stopAutoType(els.otpInput);
}

/* ============================================================================
 * Utilities: Formatting, Auto-Typing, Countdown, Notifications
 * ============================================================================ */
function formatMMSS(totalSeconds) {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function startCountdown(startSeconds) {
  if (state.countdownIntervalId !== null) {
    window.clearInterval(state.countdownIntervalId);
  }
  state.countdownRemaining = startSeconds;
  els.urgencyTimer.textContent = formatMMSS(state.countdownRemaining);

  state.countdownIntervalId = window.setInterval(() => {
    if (state.countdownRemaining > 0) {
      state.countdownRemaining -= 1;
      els.urgencyTimer.textContent = formatMMSS(state.countdownRemaining);
    }
  }, SIMULATOR_CONFIG.countdownTickMs);
}

function stopAutoType(inputEl) {
  const timer = state.autoTypeTimeouts.get(inputEl);
  if (timer) {
    window.clearTimeout(timer);
    state.timeouts.delete(timer);
    state.autoTypeTimeouts.delete(inputEl);
  }
  state.activeTypingInputs.delete(inputEl);
  updateFormActionButtons();
}

function getRandomKeystrokeDelay() {
  const { minCharMs, maxCharMs } = SIMULATOR_CONFIG.typingTiming;
  return Math.floor(minCharMs + Math.random() * (maxCharMs - minCharMs + 1));
}

function updateFormActionButtons() {
  const isLoginTyping =
    state.activeTypingInputs.has(els.loginUsername) ||
    state.activeTypingInputs.has(els.loginPassword);
  const hasUser = els.loginUsername.value.trim().length > 0;
  const hasPass = els.loginPassword.value.trim().length > 0;
  els.btnLoginNext.disabled = isLoginTyping || !hasUser || !hasPass;

  const isOtpTyping = state.activeTypingInputs.has(els.otpInput);
  const hasFullOtp = els.otpInput.value.trim().length === 6;
  els.btnOtpSubmit.disabled = isOtpTyping || !hasFullOtp;
}

/**
 * Executes a realistic "Grandma Typing" script with slow human variance,
 * hesitation pauses, typos, and backspace corrections.
 */
function runScriptedTyping(inputEl, scriptSteps, onComplete) {
  stopAutoType(inputEl);
  inputEl.classList.remove("input-error");
  inputEl.value = "";

  // Expand scripted steps into atomic actions: { op: 'char' | 'backspace' | 'pause', value }
  const queue = [];
  scriptSteps.forEach((step) => {
    if (typeof step.type === "string") {
      for (const ch of step.type) {
        queue.push({ op: "char", value: ch });
      }
    } else if (typeof step.backspace === "number" && step.backspace > 0) {
      for (let i = 0; i < step.backspace; i += 1) {
        queue.push({ op: "backspace" });
      }
    } else if (typeof step.pause === "number" && step.pause > 0) {
      queue.push({ op: "pause", value: step.pause });
    }
  });

  state.activeTypingInputs.add(inputEl);
  inputEl.focus();
  updateFormActionButtons();

  let cursor = 0;

  function stepNext() {
    if (!state.activeTypingInputs.has(inputEl)) return;

    if (cursor >= queue.length) {
      state.autoTypeTimeouts.delete(inputEl);
      state.activeTypingInputs.delete(inputEl);
      inputEl.blur();
      updateFormActionButtons();
      if (typeof onComplete === "function") onComplete();
      return;
    }

    const action = queue[cursor];
    cursor += 1;

    let delay = 0;
    if (action.op === "pause") {
      delay = action.value;
    } else if (action.op === "char") {
      inputEl.value += action.value;
      delay = getRandomKeystrokeDelay();
    } else if (action.op === "backspace") {
      inputEl.value = inputEl.value.slice(0, -1);
      delay = SIMULATOR_CONFIG.typingTiming.backspaceMs + Math.floor(Math.random() * 55);
    }

    const tid = scheduleTimeout(stepNext, delay);
    state.autoTypeTimeouts.set(inputEl, tid);
  }

  // Slight initial hesitation after tapping the field
  const startTid = scheduleTimeout(stepNext, 260);
  state.autoTypeTimeouts.set(inputEl, startTid);
}

function clearNotifications() {
  els.notificationStack.innerHTML = "";
}

function dismissBanner(bannerEl) {
  if (!bannerEl || !bannerEl.parentNode) return;
  bannerEl.classList.remove("show", "vibrate");
  bannerEl.classList.add("hiding");
  scheduleTimeout(() => {
    if (bannerEl.parentNode) {
      bannerEl.parentNode.removeChild(bannerEl);
    }
  }, 320);
}

/**
 * Creates and slides down a realistic top push notification banner.
 * Supports optional expandable preview -> full text mode or custom click handler.
 */
function showNotification({
  sender,
  badgeType = "sms",
  htmlBody,
  previewText = null,
  vibrate = true,
  autoHideMs = null,
  expandOnClick = false,
  onBannerClick = null,
}) {
  const banner = document.createElement("div");
  banner.className = "push-banner";
  if (expandOnClick || typeof onBannerClick === "function") {
    banner.classList.add("expandable");
  }

  let badgeLabel = "💬";
  if (badgeType === "bank") badgeLabel = "M";
  if (badgeType === "alert") badgeLabel = "!";

  const tapHintHtml =
    expandOnClick || typeof onBannerClick === "function"
      ? `<span class="push-tap-hint">Tap to expand</span>`
      : "";

  const closeBtnHtml = expandOnClick
    ? `<button type="button" class="push-close-btn" aria-label="Dismiss notification">&times;</button>`
    : "";

  const bodyMarkup = previewText
    ? `<span class="push-preview-text">${escapeHtml(previewText)}</span>
       <div class="push-full-text"><div class="push-full-text-inner">${htmlBody}</div></div>`
    : htmlBody;

  banner.innerHTML = `
    <div class="push-header">
      <div class="push-sender-wrap">
        <span class="push-app-badge badge-${badgeType}">${badgeLabel}</span>
        <span class="push-sender"></span>
      </div>
      <div class="push-header-actions">
        ${tapHintHtml}
        <span class="push-time">now</span>
        ${closeBtnHtml}
      </div>
    </div>
    <div class="push-body">${bodyMarkup}</div>
  `;

  banner.querySelector(".push-sender").textContent = sender;

  const closeBtn = banner.querySelector(".push-close-btn");
  if (closeBtn) {
    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      dismissBanner(banner);
    });
  }

  banner.addEventListener("click", (e) => {
    if (e.target.closest(".push-link")) return;

    if (typeof onBannerClick === "function") {
      onBannerClick(banner, e);
      return;
    }

    if (expandOnClick) {
      if (!banner.classList.contains("is-expanded")) {
        banner.classList.add("is-expanded");
      }
      return;
    }

    dismissBanner(banner);
  });

  // Prepend newest alerts on top for authentic cascade stacking
  els.notificationStack.prepend(banner);

  // Trigger slide + vibration on next frame
  window.requestAnimationFrame(() => {
    banner.classList.add("show");
    if (vibrate) banner.classList.add("vibrate");
  });

  if (autoHideMs) {
    scheduleTimeout(() => dismissBanner(banner), autoHideMs);
  }

  return banner;
}

/* ============================================================================
 * Screen & Beat State Machine (Beats 1 - 5)
 * ============================================================================ */
function setActiveScreen(screenName) {
  els.screenHome.classList.toggle("active", screenName === "home");
  els.screenMessages.classList.toggle("active", screenName === "messages");
  els.screenBrowser.classList.toggle("active", screenName === "browser");
  els.screenBankApp.classList.toggle("active", screenName === "bank");

  // Adjust status bar & home indicator contrast to match active screen
  const lightBackground = screenName === "browser" || screenName === "messages";
  els.statusBar.classList.toggle("dark-text", lightBackground);
  els.homeIndicator.classList.toggle(
    "dark",
    screenName === "browser" || screenName === "bank" || screenName === "messages"
  );
}

function goToBeat(beatNumber, options = {}) {
  const clampedBeat = Math.max(1, Math.min(5, beatNumber));
  clearAllScheduledWork();
  clearNotifications();

  // Blur any focused input so off-camera arrow keys stay responsive
  if (document.activeElement && document.activeElement.tagName === "INPUT") {
    document.activeElement.blur();
  }

  state.currentBeat = clampedBeat;
  els.cueStatus.textContent = `Beat ${clampedBeat} / 5`;

  if (clampedBeat === 1) {
    runBeat1();
  } else if (clampedBeat === 2) {
    runBeat2(options);
  } else if (clampedBeat === 3) {
    runBeat3(options);
  } else if (clampedBeat === 4) {
    runBeat4();
  } else if (clampedBeat === 5) {
    runBeat5();
  }
}

/* --- BEAT 1: Home Screen & Compact Expandable Phishing SMS Notification --- */
function runBeat1() {
  setActiveScreen("home");
  els.processingOverlay.classList.add("hidden");

  // Populate expanded Messages thread view copy
  els.messagesSenderName.textContent = SIMULATOR_CONFIG.beat1SmsSender;
  els.messagesFullText.textContent = SIMULATOR_CONFIG.beat1SmsBodyBeforeLink;
  els.messagesLinkText.textContent = SIMULATOR_CONFIG.beat1SmsUrl;

  scheduleTimeout(() => {
    showNotification({
      sender: SIMULATOR_CONFIG.beat1SmsSender,
      badgeType: "sms",
      previewText: SIMULATOR_CONFIG.beat1SmsPreview,
      htmlBody: escapeHtml(SIMULATOR_CONFIG.beat1SmsPreview),
      vibrate: true,
      onBannerClick: (banner) => {
        dismissBanner(banner);
        setActiveScreen("messages");
      },
    });
  }, SIMULATOR_CONFIG.beat1SmsDelayMs);
}

/* --- BEAT 2: Spoofed Login Page --- */
function runBeat2() {
  setActiveScreen("browser");
  els.spoofLoginView.classList.remove("hidden");
  els.spoofOtpView.classList.add("hidden");
  els.processingOverlay.classList.add("hidden");

  els.loginUsername.value = "";
  els.loginPassword.value = "";
  els.loginUsername.classList.remove("input-error");
  els.loginPassword.classList.remove("input-error");
  updateFormActionButtons();

  startCountdown(SIMULATOR_CONFIG.beat2CountdownStartSeconds);
}

/* --- BEAT 3: OTP Interception & Expandable Real SMS Drop --- */
function runBeat3() {
  setActiveScreen("browser");
  els.spoofLoginView.classList.add("hidden");
  els.spoofOtpView.classList.remove("hidden");
  els.processingOverlay.classList.add("hidden");

  els.otpInput.value = "";
  els.otpInput.classList.remove("input-error");
  updateFormActionButtons();

  startCountdown(SIMULATOR_CONFIG.beat3CountdownJumpSeconds);

  scheduleTimeout(() => {
    showNotification({
      sender: SIMULATOR_CONFIG.beat3SmsSender,
      badgeType: "sms",
      previewText: SIMULATOR_CONFIG.beat3SmsPreview,
      htmlBody: `Your OTP is <span class="push-otp-code">${escapeHtml(SIMULATOR_CONFIG.beat3OtpCode)}</span>. Do NOT share this code with anyone. Bank staff will never ask for this.`,
      vibrate: true,
      expandOnClick: true,
      autoHideMs: SIMULATOR_CONFIG.beat3OtpAutoHideMs,
    });
  }, SIMULATOR_CONFIG.beat3OtpSmsDelayMs);
}

/* --- BEAT 4: Processing / Spinning Wheel --- */
function runBeat4() {
  setActiveScreen("browser");
  els.spoofLoginView.classList.add("hidden");
  els.spoofOtpView.classList.remove("hidden");
  els.processingOverlay.classList.remove("hidden");

  // Keep countdown running quietly behind overlay until redirect
  if (state.countdownIntervalId === null) {
    startCountdown(state.countdownRemaining || SIMULATOR_CONFIG.beat3CountdownJumpSeconds);
  }

  scheduleTimeout(() => {
    goToBeat(5);
  }, SIMULATOR_CONFIG.beat4ProcessingDurationMs);
}

/* --- BEAT 5: Official App & Cascading Drain Alerts --- */
function runBeat5() {
  els.processingOverlay.classList.add("hidden");
  setActiveScreen("bank");

  state.refreshCount = 0;
  els.balanceUpdated.textContent = "Updated just now";

  // Cascade 3 push notifications 0.6s apart
  SIMULATOR_CONFIG.beat5Alerts.forEach((alert, idx) => {
    const delay =
      SIMULATOR_CONFIG.beat5FirstAlertDelayMs +
      idx * SIMULATOR_CONFIG.beat5CascadeIntervalMs;

    scheduleTimeout(() => {
      showNotification({
        sender: alert.sender,
        badgeType: alert.badgeType,
        htmlBody: escapeHtml(alert.text),
        vibrate: true,
        autoHideMs: SIMULATOR_CONFIG.beat5AlertsAutoHideMs,
      });
    }, delay);
  });
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ============================================================================
 * Interactive Event Listeners (Actor & Director Controls)
 * ============================================================================ */

// Beat 1 Expanded Messages Thread Links
els.phishingThreadLink.addEventListener("click", (e) => {
  e.preventDefault();
  goToBeat(2);
});

els.messagesBackBtn.addEventListener("click", () => {
  setActiveScreen("home");
});

// Beat 2: Click-to-autofill ("Grandma Typing" script) + manual typing support
els.loginUsername.addEventListener("click", () => {
  if (
    els.loginUsername.value === "" &&
    !state.activeTypingInputs.has(els.loginUsername)
  ) {
    runScriptedTyping(els.loginUsername, SIMULATOR_CONFIG.typingScripts.username);
  }
});

els.loginPassword.addEventListener("click", () => {
  if (
    els.loginPassword.value === "" &&
    !state.activeTypingInputs.has(els.loginPassword)
  ) {
    runScriptedTyping(els.loginPassword, SIMULATOR_CONFIG.typingScripts.password);
  }
});

// If operator starts typing manually, cancel auto-typing immediately
[els.loginUsername, els.loginPassword, els.otpInput].forEach((input) => {
  input.addEventListener("keydown", (e) => {
    if (e.key.length === 1 || e.key === "Backspace") {
      stopAutoType(input);
      input.classList.remove("input-error");
    }
  });
  input.addEventListener("input", updateFormActionButtons);
});

els.spoofLoginForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (els.btnLoginNext.disabled) return;
  goToBeat(3);
});

// Beat 3: Click OTP input to run scripted typing (849 -> 3 -> BS -> 201), or type manually
els.otpInput.addEventListener("click", () => {
  if (els.otpInput.value === "" && !state.activeTypingInputs.has(els.otpInput)) {
    runScriptedTyping(els.otpInput, SIMULATOR_CONFIG.typingScripts.otp);
  }
});

els.spoofOtpForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (els.btnOtpSubmit.disabled) return;
  goToBeat(4);
});

// Beat 5: Stubborn ₱0.00 Balance Refresh Button (supports rapid repeated taps)
els.btnRefreshBalance.addEventListener("click", () => {
  state.refreshCount += 1;

  if (state.refreshTimeoutId !== null) {
    window.clearTimeout(state.refreshTimeoutId);
    state.timeouts.delete(state.refreshTimeoutId);
    state.refreshTimeoutId = null;
  }

  // Clear stacked banners on tap if any remain so actor sees ₱0.00 clearly
  clearNotifications();

  els.refreshIcon.classList.remove("spinning");
  els.balanceAmount.classList.remove("pulse-zero");

  // Force reflow so rapid repeated taps always retrigger animations
  void els.refreshIcon.offsetWidth;

  els.refreshIcon.classList.add("spinning");
  els.balanceAmount.classList.add("pulse-zero");
  els.balanceUpdated.textContent = "Checking balance...";

  state.refreshTimeoutId = scheduleTimeout(() => {
    els.refreshIcon.classList.remove("spinning");
    els.balanceAmount.classList.remove("pulse-zero");
    els.balanceUpdated.textContent = "Updated just now";
    state.refreshTimeoutId = null;
  }, SIMULATOR_CONFIG.refreshSpinDurationMs);
});

// Director's Cue Bar Buttons
els.cuePrev.addEventListener("click", () => {
  goToBeat(state.currentBeat - 1);
});

els.cueNext.addEventListener("click", () => {
  if (state.currentBeat < 5) {
    goToBeat(state.currentBeat + 1);
  }
});

els.cueReset.addEventListener("click", () => {
  goToBeat(1);
});

// Off-camera Keyboard Controls: Left/Right arrows (beats), F (autofill), R (reset)
document.addEventListener("keydown", (e) => {
  const activeTag = document.activeElement ? document.activeElement.tagName : "";
  const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA";

  if (e.key === "ArrowRight" && !isTyping) {
    e.preventDefault();
    if (state.currentBeat < 5) goToBeat(state.currentBeat + 1);
  } else if (e.key === "ArrowLeft" && !isTyping) {
    e.preventDefault();
    if (state.currentBeat > 1) goToBeat(state.currentBeat - 1);
  } else if ((e.key === "f" || e.key === "F") && !isTyping) {
    e.preventDefault();
    if (state.currentBeat === 2) {
      const isAlreadyTyping =
        state.activeTypingInputs.has(els.loginUsername) ||
        state.activeTypingInputs.has(els.loginPassword);
      if (isAlreadyTyping) return;

      if (els.loginUsername.value === "") {
        runScriptedTyping(
          els.loginUsername,
          SIMULATOR_CONFIG.typingScripts.username,
          () => {
            if (els.loginPassword.value === "" && state.currentBeat === 2) {
              scheduleTimeout(() => {
                if (state.currentBeat === 2) {
                  runScriptedTyping(
                    els.loginPassword,
                    SIMULATOR_CONFIG.typingScripts.password
                  );
                }
              }, 420);
            }
          }
        );
      } else if (els.loginPassword.value === "") {
        runScriptedTyping(
          els.loginPassword,
          SIMULATOR_CONFIG.typingScripts.password
        );
      }
    } else if (state.currentBeat === 3) {
      if (
        els.otpInput.value === "" &&
        !state.activeTypingInputs.has(els.otpInput)
      ) {
        runScriptedTyping(els.otpInput, SIMULATOR_CONFIG.typingScripts.otp);
      }
    }
  } else if ((e.key === "r" || e.key === "R") && !isTyping) {
    e.preventDefault();
    goToBeat(1);
  } else if (e.key === "Escape" && isTyping) {
    document.activeElement.blur();
  }
});

/* ============================================================================
 * Initialize Simulator
 * ============================================================================ */
function init() {
  els.statusTime.textContent = SIMULATOR_CONFIG.displayTime;
  els.homeClock.textContent = SIMULATOR_CONFIG.displayTime;
  els.homeDate.textContent = SIMULATOR_CONFIG.displayDate;
  goToBeat(1);
}

init();
